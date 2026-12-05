"""Regenerate tests/fixtures/crosscheck.json: random 3×3 sequences and their facelets."""

from __future__ import annotations

import json
import random
import sys
from pathlib import Path

TESTS_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(TESTS_DIR.parent))

from cubesim import Cube  # noqa: E402

SEED = 20261107
CASES = 1000
BASES = (
    list("UDLRFB")
    + [f"1{f}" for f in "UDLRFB"]
    + [f"2{f}" for f in "UDLRFB"]
    + [f"{f}w" for f in "UDLRFB"]
    + [f"2{f}w" for f in "UDLRFB"]
    + list("udlrfb")
    + list("MES")
    + list("xyz")
)
SUFFIXES = ("", "'", "2", "2'")


def main() -> None:
    rng = random.Random(SEED)
    cases: list[str] = []
    for _ in range(CASES):
        moves = " ".join(
            rng.choice(BASES) + rng.choice(SUFFIXES) for _ in range(rng.randint(1, 40))
        )
        cube = Cube(3)
        cube.apply_all(moves)
        cases.append(json.dumps({"moves": moves, "facelets": cube.facelets()}))
    out = TESTS_DIR / "fixtures" / "crosscheck.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text('{"size":3,"cases":[\n' + ",\n".join(cases) + "\n]}\n")


if __name__ == "__main__":
    main()
