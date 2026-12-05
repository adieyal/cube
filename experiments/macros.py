"""Macro moves: short algorithms the greedy search can take as a single step.

Each base macro is included in all 24 cube orientations (by relabelling its faces) and
as its inverse; macros that permute the cube identically are kept once. A macro is
named by its turns joined with spaces, e.g. "R U R' U'".
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from cubesim import FACE_ORDER, move_sources, sequence_sources  # noqa: E402

BASE_MACROS = [
    "R U R' U'",  # sexy move
    "R' F R F'",  # sledgehammer
    "R' F R' B2 R F' R' B2 R2",  # corner 3-cycle (A-perm)
    "R U' R U R U R U' R' U' R2",  # edge 3-cycle (U-perm)
]
SHORT_MACROS = BASE_MACROS[:2]  # the two 4-turn macros
_INVERSE_SUFFIX = {"": "'", "'": "", "2": "2"}


def orientations(n: int = 3) -> list[dict[str, str]]:
    """The 24 face relabellings given by whole-cube rotations."""
    identity = tuple(range(6 * n * n))
    rotations = {identity}
    frontier = [identity]
    generators = [move_sources(r, n) for r in "xyz"]
    while frontier:
        r = frontier.pop()
        for g in generators:
            nxt = tuple(r[i] for i in g)
            if nxt not in rotations:
                rotations.add(nxt)
                frontier.append(nxt)
    faces = {move_sources(f, n): f for f in FACE_ORDER}
    mappings: list[dict[str, str]] = []
    for r in sorted(rotations):
        inverse = [0] * len(r)
        for j, s in enumerate(r):
            inverse[s] = j
        mapping: dict[str, str] = {}
        for f in FACE_ORDER:
            turn = move_sources(f, n)
            conjugate = tuple(r[turn[inverse[j]]] for j in range(len(r)))
            mapping[f] = faces[conjugate]
        mappings.append(mapping)
    return mappings


def invert(turns: list[str]) -> list[str]:
    return [t[0] + _INVERSE_SUFFIX[t[1:]] for t in reversed(turns)]


def macro_library(n: int = 3, bases: list[str] = BASE_MACROS) -> list[str]:
    """Every orientation and inverse of bases, one per distinct permutation."""
    seen: set[tuple[int, ...]] = set()
    library: list[str] = []
    for base in bases:
        for mapping in orientations(n):
            turns = [mapping[t[0]] + t[1:] for t in base.split()]
            for variant in (turns, invert(turns)):
                src = sequence_sources(variant, n)
                if src not in seen:
                    seen.add(src)
                    library.append(" ".join(variant))
    return library
