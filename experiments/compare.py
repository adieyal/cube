"""Compare results files on the same measures, whatever score each experiment used.

Usage: python3 experiments/compare.py results/a.json results/b.json ...

Each attempt's final position is rebuilt from its scramble and moves, then measured as:
sticker fraction, edges solved (of 12), corners solved (of 8), solved, and moves used.
"""

from __future__ import annotations

import json
import statistics
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from cubesim import Cube  # noqa: E402
from edges_first import piece_counts  # noqa: E402


def measure(path: Path) -> str:
    data = json.loads(path.read_text())
    rows: list[tuple[float, int, int, bool, int]] = []
    for attempt in data["attempts"]:
        cube = Cube(data["experiment"]["size"])
        cube.apply_all(attempt["scramble"])
        for move in attempt["moves"]:
            cube.apply(move)
        edges, corners, stickers = piece_counts(cube.facelets())
        rows.append((stickers / 54, edges, corners, cube.is_solved(), len(attempt["moves"])))
    sticker, edges, corners, solved, moves = zip(*rows)
    mean = statistics.mean
    return (
        f"{path.stem:44} n={len(rows):<4} stickers={mean(sticker):.3f}  "
        f"edges={mean(edges):5.2f}/12  corners={mean(corners):4.2f}/8  "
        f"solved={sum(solved):<3} moves={mean(moves):4.1f}"
    )


if __name__ == "__main__":
    for arg in sys.argv[1:]:
        print(measure(Path(arg)))
