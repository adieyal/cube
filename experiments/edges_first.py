"""Edges-first score for the 3×3: whole solved pieces, edges weighted over corners.

A piece is solved when every one of its stickers matches its face's centre (in place and
oriented). The score ranks positions by EDGE_WEIGHT·edges + corners solved; the count of
matching stickers only breaks ties between positions with the same piece score.
"""

from __future__ import annotations

import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from cubesim import Cube, cubie_positions  # noqa: E402

EDGE_WEIGHT = 3
# Larger than any sticker count (54), so stickers can never outweigh one corner.
PIECE_SCALE = 55
Slot = tuple[int, ...]


def piece_slots(n: int = 3) -> tuple[list[Slot], list[Slot]]:
    """Facelet indices of each edge slot and each corner slot."""
    if n != 3:
        raise ValueError("edges_first is defined for the 3×3 only")
    groups: dict[tuple[int, int, int], list[int]] = defaultdict(list)
    for index, position in enumerate(cubie_positions(n)):
        groups[position].append(index)
    edges = [tuple(g) for g in groups.values() if len(g) == 2]
    corners = [tuple(g) for g in groups.values() if len(g) == 3]
    return edges, corners


EDGES, CORNERS = piece_slots(3)


def centre(index: int, n: int = 3) -> int:
    size = n * n
    return (index // size) * size + size // 2


def piece_counts(state: tuple[str, ...] | str) -> tuple[int, int, int]:
    """(edges solved, corners solved, stickers matching their centre) on a 3×3."""
    def solved(slot: Slot) -> bool:
        return all(state[i] == state[centre(i)] for i in slot)

    stickers = sum(state[i] == state[centre(i)] for i in range(54))
    return sum(map(solved, EDGES)), sum(map(solved, CORNERS)), stickers


def objective(state: tuple[str, ...] | str) -> int:
    """Integer form of the score; the search maximises this."""
    edges, corners, stickers = piece_counts(state)
    return PIECE_SCALE * (EDGE_WEIGHT * edges + corners) + stickers


MAX_OBJECTIVE = PIECE_SCALE * (EDGE_WEIGHT * 12 + 8) + 54


def edges_first(cube: Cube) -> float:
    """Score in [0, 1]; 1 only when solved."""
    return objective(cube.facelets()) / MAX_OBJECTIVE
