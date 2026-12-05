"""Example experiment: random face turns, scored by the fraction of correct stickers."""

from __future__ import annotations

import random
import sys
from pathlib import Path

CUBE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(CUBE_DIR))

from cubesim import FACE_ORDER, Cube  # noqa: E402
from harness import run_experiment  # noqa: E402

FACES = "UDRLFB"
SUFFIXES = ("", "'", "2")


def random_walk(cube: Cube, move_limit: int, rng: random.Random) -> list[str]:
    return [rng.choice(FACES) + rng.choice(SUFFIXES) for _ in range(move_limit)]


def sticker_fraction(cube: Cube) -> float:
    """Fraction of stickers matching their face's centre (majority colour for even N)."""
    n = cube.n
    size = n * n
    stickers = cube.facelets()
    matching = 0
    for f in range(6):
        face = stickers[f * size:(f + 1) * size]
        if n % 2:
            matching += face.count(face[size // 2])
        else:
            matching += max(face.count(c) for c in FACE_ORDER)
    return matching / (6 * size)


if __name__ == "__main__":
    run_experiment(
        random_walk,
        sticker_fraction,
        attempts=200,
        move_limit=20,
        start="random:25",
        seed=42,
        out=CUBE_DIR / "results" / "random_walk.json",
    )
