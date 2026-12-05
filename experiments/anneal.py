"""Simulated annealing over a fixed-length move sequence.

Usage: python3 experiments/anneal.py [iterations] [move_limit] [t0] [t_end] [swap] [schedule]
                                     [stickers|edges_first]
       (defaults: 20000 iterations, limit 40, t0 2.0, t_end 0.05, swap 0.0, inverse,
        stickers; for edges_first, temperatures are in corners rather than stickers)

The solution is a sequence of `move_limit` face turns, starting random. Each iteration
replaces one random position with a different random face turn. A sequence scores the
best matching-sticker count reached at any point along it. A change is kept if it scores
no worse, or otherwise with probability exp(Δ / T), Δ in stickers (negative when worse).
T cools from t0 to t_end along an inverse or logarithmic schedule (see make_anneal).
The best sequence ever seen is returned, cut at the first point reaching its best score.
"""

from __future__ import annotations

import math
import random
import sys
from pathlib import Path

CUBE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(CUBE_DIR))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from cubesim import Cube  # noqa: E402
from edges_first import PIECE_SCALE, edges_first  # noqa: E402
from greedy import (  # noqa: E402
    FACE_TURNS,
    MoveTable,
    Objective,
    State,
    initial_value,
    move_delta,
    move_table,
)
from harness import Algorithm, run_experiment  # noqa: E402
from random_walk import sticker_fraction  # noqa: E402


def replay_from(
    table: MoveTable, seq: list[str], states: list[State], counts: list[int], start: int
) -> None:
    """Recompute states[i+1] and counts[i+1] for every i >= start."""
    for i in range(start, len(seq)):
        apply, crossing, touched = table[seq[i]]
        state = states[i]
        states[i + 1] = apply(state)
        counts[i + 1] = counts[i] + move_delta(state, crossing, touched)


def make_anneal(
    iterations: int,
    t0: float,
    t_end: float,
    swap: float = 0.0,
    schedule: str = "inverse",
    objective: Objective = "stickers",
) -> Algorithm:
    """swap: fraction of iterations that swap two neighbouring moves instead of
    replacing one (swaps alone could never change which moves the sequence holds).

    schedule, both running from t0 at k=0 to t_end at the last iteration:
      inverse: T_k = t0 / (1 + α·k)
      log:     T_k = t0 / (1 + β·ln(1 + k))   (cools fast early, then flattens)
    """
    last = max(1, iterations - 1)
    if schedule == "inverse":
        alpha = (t0 / t_end - 1) / last
        temperatures = [t0 / (1 + alpha * k) for k in range(iterations)]
    elif schedule == "log":
        beta = (t0 / t_end - 1) / math.log(1 + last)
        temperatures = [t0 / (1 + beta * math.log(1 + k)) for k in range(iterations)]
    else:
        raise ValueError(f"unknown schedule {schedule!r}")

    # Temperatures are in the objective's natural unit: one sticker, or one corner
    # (PIECE_SCALE points) for edges_first, so t0/t_end mean the same kind of loss.
    unit = PIECE_SCALE if objective == "edges_first" else 1

    def anneal(cube: Cube, move_limit: int, rng: random.Random) -> list[str]:
        table = move_table(cube.n, objective)
        start: State = tuple(cube.facelets())
        seq = [rng.choice(FACE_TURNS) for _ in range(move_limit)]
        states: list[State] = [start] * (move_limit + 1)
        counts = [initial_value(start, cube.n, objective)] * (move_limit + 1)
        replay_from(table, seq, states, counts, 0)

        current = max(counts)
        best, best_seq = current, list(seq)
        for k in range(iterations):
            temperature = temperatures[k]
            old_seq = list(seq)
            if swap and move_limit > 1 and rng.random() < swap:  # swap=0 keeps the rng stream
                pos = rng.randrange(move_limit - 1)
                seq[pos], seq[pos + 1] = seq[pos + 1], seq[pos]
            else:
                pos = rng.randrange(move_limit)
                seq[pos] = rng.choice([m for m in FACE_TURNS if m != seq[pos]])
            saved_states, saved_counts = states[pos + 1:], counts[pos + 1:]
            replay_from(table, seq, states, counts, pos)

            delta = max(counts) - current
            if delta >= 0 or rng.random() < math.exp(delta / unit / temperature):
                current += delta
                if current > best:
                    best, best_seq = current, list(seq)
            else:
                seq[:] = old_seq
                states[pos + 1:], counts[pos + 1:] = saved_states, saved_counts

        # Cut the best sequence at the first point that reaches its best score.
        best_counts = [initial_value(start, cube.n, objective)] * (move_limit + 1)
        replay_from(table, best_seq, [start] * (move_limit + 1), best_counts, 0)
        return best_seq[: best_counts.index(max(best_counts))]

    anneal.__name__ = "anneal" + ("" if objective == "stickers" else f"_{objective}")
    return anneal


if __name__ == "__main__":
    iterations = int(sys.argv[1]) if len(sys.argv) > 1 else 20000
    limit = int(sys.argv[2]) if len(sys.argv) > 2 else 40
    t0 = float(sys.argv[3]) if len(sys.argv) > 3 else 2.0
    t_end = float(sys.argv[4]) if len(sys.argv) > 4 else 0.05
    swap = float(sys.argv[5]) if len(sys.argv) > 5 else 0.0
    schedule = sys.argv[6] if len(sys.argv) > 6 else "inverse"
    objective: Objective = "edges_first" if sys.argv[7:8] == ["edges_first"] else "stickers"
    default = (iterations, limit, t0, t_end, swap, schedule) == (
        20000, 40, 2.0, 0.05, 0.0, "inverse"
    )
    name = "anneal" if default else f"anneal_i{iterations}_l{limit}_t{t0}-{t_end}"
    if swap:
        name += f"_swap{swap}"
    if schedule != "inverse":
        name += f"_{schedule}"
    if objective != "stickers":
        name += f"_{objective}"
    run_experiment(
        make_anneal(iterations, t0, t_end, swap, schedule, objective),
        edges_first if objective == "edges_first" else sticker_fraction,
        attempts=100,
        move_limit=limit,
        start="random:25",
        seed=42,
        out=CUBE_DIR / "results" / f"{name}.json",
    )
