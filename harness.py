"""Run a cube algorithm many times and write the results JSON (format cube-experiment/1)."""

from __future__ import annotations

import json
import os
import random
import sys
from collections.abc import Callable
from contextlib import ExitStack
from dataclasses import dataclass
from multiprocessing import get_context
from datetime import datetime, timezone
from pathlib import Path

from typing import TypedDict

from cubesim import Cube, expand_sequence, random_scramble

Algorithm = Callable[[Cube, int, random.Random], list[str]]
Score = Callable[[Cube], float]


class AttemptRecord(TypedDict):
    index: int
    seed: int
    scramble: str
    moves: list[str]
    scores: list[float]
    final: str


class ExperimentInfo(TypedDict):
    algorithm: str
    score: str
    attempts: int
    move_limit: int
    start: str
    seed: int
    timestamp: str
    size: int


class Results(TypedDict):
    format: str
    experiment: ExperimentInfo
    attempts: list[AttemptRecord]


def run_experiment(
    algorithm: Algorithm,
    score: Score,
    attempts: int,
    move_limit: int,
    start: str,
    seed: int,
    out: str | Path,
    size: int = 3,
    workers: int | None = None,
) -> None:
    """Run `attempts` attempts and write the results JSON.

    workers: processes to run attempts in (default: all CPU cores; 1 runs in-process).
    The output is identical whatever the worker count.
    """
    random_length: int | None = None
    if start.startswith("random:"):
        random_length = int(start.removeprefix("random:"))
        if random_length < 0:
            raise ValueError(f"negative scramble length in start {start!r}")
    # Expanding (not just re-spacing) keeps comments and groups from changing meaning;
    # it also fails fast on an invalid fixed start.
    fixed_scramble = "" if random_length is not None else " ".join(expand_sequence(start, size))

    master = random.Random(seed)
    seeds = [master.getrandbits(32) for _ in range(attempts)]
    global _JOB
    _JOB = _Job(algorithm, score, move_limit, size, random_length, fixed_scramble)

    records: list[AttemptRecord] = []
    step = max(1, attempts // 100)
    workers = min(workers or os.cpu_count() or 1, attempts) or 1
    with ExitStack() as stack:
        if workers == 1:
            results_iter = map(_run_attempt, enumerate(seeds))
        else:
            # fork: workers inherit _JOB, so closures (e.g. make_greedy) need no pickling.
            pool = stack.enter_context(get_context("fork").Pool(workers))
            results_iter = pool.imap(_run_attempt, enumerate(seeds))
        for record in results_iter:  # imap keeps attempt order, so output matches a serial run
            records.append(record)
            done = len(records)
            if done % step == 0 or done == attempts:
                sys.stderr.write(f"\r{algorithm.__name__}: attempt {done}/{attempts}")
                sys.stderr.flush()
    sys.stderr.write("\n")

    results: Results = {
        "format": "cube-experiment/1",
        "experiment": {
            "algorithm": algorithm.__name__,
            "score": score.__name__,
            "attempts": attempts,
            "move_limit": move_limit,
            "start": start,
            "seed": seed,
            "timestamp": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "size": size,
        },
        "attempts": records,
    }
    out_path = Path(out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("w") as f:
        json.dump(results, f, separators=(",", ":"))


@dataclass(frozen=True)
class _Job:
    algorithm: Algorithm
    score: Score
    move_limit: int
    size: int
    random_length: int | None
    fixed_scramble: str


_JOB: _Job | None = None  # set by run_experiment before attempts run (inherited by forked workers)


def _run_attempt(item: tuple[int, int]) -> AttemptRecord:
    index, attempt_seed = item
    job = _JOB
    assert job is not None
    where = f"attempt {index} (seed {attempt_seed})"
    rng = random.Random(attempt_seed)
    if job.random_length is None:
        scramble = job.fixed_scramble
    else:
        scramble = " ".join(random_scramble(job.random_length, rng, job.size))
    start_cube = Cube(job.size)
    start_cube.apply_all(scramble)

    try:
        moves = job.algorithm(start_cube.copy(), job.move_limit, rng)
    except Exception as exc:
        raise RuntimeError(f"{where}: algorithm raised {exc!r}") from exc
    if len(moves) > job.move_limit:
        raise RuntimeError(
            f"{where}: algorithm returned {len(moves)} moves, limit is {job.move_limit}"
        )

    cube = start_cube.copy()
    scores = [_score(job.score, cube, where)]
    for move in moves:
        try:
            cube.apply(move)
        except ValueError as exc:
            raise RuntimeError(f"{where}: {exc}") from exc
        scores.append(_score(job.score, cube, where))

    return {
        "index": index,
        "seed": attempt_seed,
        "scramble": scramble,
        "moves": list(moves),
        "scores": scores,
        "final": cube.facelets(),
    }


def _score(score: Score, cube: Cube, where: str) -> float:
    try:
        return score(cube.copy())  # a score that mutates its cube must not alter the replay
    except Exception as exc:
        raise RuntimeError(f"{where}: score raised {exc!r}") from exc
