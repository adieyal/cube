"""How each approach does as the scramble gets longer.

Usage: python3 experiments/short_scrambles.py

Runs each algorithm (edges_first score, seed 42, 100 attempts) from random scrambles of
each length in LENGTHS, writes results/short/<algorithm>_s<length>.json, then prints the
number solved per algorithm and length.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

CUBE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(CUBE_DIR))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from anneal import make_anneal  # noqa: E402
from cubesim import Cube  # noqa: E402
from edges_first import edges_first  # noqa: E402
from genetic import make_genetic  # noqa: E402
from greedy import make_greedy  # noqa: E402
from harness import Algorithm, run_experiment  # noqa: E402

LENGTHS = [1, 2, 3, 4, 5, 6, 8, 10, 15]
# (label, algorithm, move limit in turns)
RUNS: list[tuple[str, Algorithm, int]] = [
    ("greedy_d3", make_greedy(3, "edges_first"), 40),
    ("greedy_d2_macros", make_greedy(2, "edges_first", "macros"), 150),
    ("anneal_20k", make_anneal(20000, 2.0, 0.05, objective="edges_first"), 40),
    ("genetic_p100_g200", make_genetic(100, 200, "edges_first"), 40),
]


def solved_count(path: Path) -> int:
    data = json.loads(path.read_text())
    count = 0
    for attempt in data["attempts"]:
        cube = Cube(data["experiment"]["size"])
        cube.apply_all(attempt["scramble"])
        for move in attempt["moves"]:
            cube.apply(move)
        count += cube.is_solved()
    return count


if __name__ == "__main__":
    out_dir = CUBE_DIR / "results" / "short"
    table: dict[str, list[int]] = {}
    for label, algorithm, limit in RUNS:
        for length in LENGTHS:
            out = out_dir / f"{label}_s{length}.json"
            run_experiment(
                algorithm, edges_first, attempts=100, move_limit=limit,
                start=f"random:{length}", seed=42, out=out,
            )
            table.setdefault(label, []).append(solved_count(out))
    print("solved of 100, by scramble length")
    print(f"{'':20}" + "".join(f"{n:>5}" for n in LENGTHS))
    for label, counts in table.items():
        print(f"{label:20}" + "".join(f"{c:>5}" for c in counts))
