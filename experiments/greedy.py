"""Greedy lookahead: apply the first move of the best sequence of up to `depth` face turns.

Usage: python3 experiments/greedy.py [depth] [move_limit] [stickers|edges_first]
                                      [macros|macros_short]
       (defaults: depth 2, limit 20, stickers)

At each step it searches every sequence of 1..depth face turns (no two consecutive turns
on the same face) and takes the best sticker_fraction reachable. If that is no better than
the current score it stops; otherwise it applies only the first move of a best sequence
and plans again. Ties are broken by the attempt's seeded rng, so runs are reproducible.

The search is specialised to sticker_fraction on odd N: it works on the raw facelet tuple
and updates the matching-sticker count from only the stickers a move carries onto another
face (12 on a 3×3), instead of rescoring the whole cube at every position.
"""

from __future__ import annotations

import operator
import random
import sys
from collections.abc import Callable
from pathlib import Path
from typing import Literal

CUBE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(CUBE_DIR))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from cubesim import Cube, sequence_sources  # noqa: E402
from edges_first import CORNERS, EDGE_WEIGHT, EDGES, PIECE_SCALE, edges_first  # noqa: E402
from edges_first import objective as edges_objective  # noqa: E402
from harness import Algorithm, run_experiment  # noqa: E402
from macros import BASE_MACROS, SHORT_MACROS, macro_library  # noqa: E402
from random_walk import sticker_fraction  # noqa: E402

FACE_TURNS = [face + suffix for face in "UDRLFB" for suffix in ("", "'", "2")]
# Opposite faces commute (U D == D U), so below the first move only one order is
# explored: a move on the second face of a pair may not follow its partner (no U after D).
_PARTNER_BEFORE = {"D": "U", "L": "R", "B": "F"}
_AXIS = {"U": 0, "D": 0, "R": 1, "L": 1, "F": 2, "B": 2}

State = tuple[str, ...]
Triple = tuple[int, int, int]  # (target index, source index, centre index of target's face)
# Per piece slot a move touches: (weight, its facelets as triples).
SlotCheck = tuple[int, list[Triple]]
# Per move: apply it to a state; the triples for the stickers that change the count;
# and the piece slots it touches. Face turns never move centres.
MoveTable = dict[str, tuple[Callable[[State], State], list[Triple], list[SlotCheck]]]
Objective = Literal["stickers", "edges_first"]
# none: face turns only; macros: all BASE_MACROS; macros_short: the 4-turn ones only.
MacroSet = Literal["none", "macros", "macros_short"]


def move_table(
    n: int, objective: Objective = "stickers", macros: list[str] | None = None
) -> MoveTable:
    """Tables for updating the objective from only what a move changes.

    macros: extra steps, each a space-separated turn sequence (see macros.py).

    stickers:    matching-sticker count (sticker_fraction × 6N², odd N).
    edges_first: edges_first.objective (3×3 only) — piece slots weighted, stickers
                 as the tiebreaker.
    """
    if n % 2 == 0:
        raise ValueError("greedy's incremental score needs fixed centres (odd N)")
    size = n * n

    def triple(j: int, s: int) -> Triple:
        return (j, s, (j // size) * size + size // 2)

    slots: list[tuple[int, tuple[int, ...]]] = []
    if objective == "edges_first":
        weight = PIECE_SCALE * EDGE_WEIGHT
        slots = [(weight, slot) for slot in EDGES] + [(PIECE_SCALE, slot) for slot in CORNERS]
    table: MoveTable = {}
    for move in FACE_TURNS + (macros or []):
        src = sequence_sources(move.split(), n)
        # A face turn's other moved stickers stay within the turning face, which keeps its
        # count; a macro also shuffles stickers between faces' positions, so it needs all.
        if " " in move:
            crossing = [triple(j, s) for j, s in enumerate(src) if j != s]
        else:
            crossing = [triple(j, s) for j, s in enumerate(src) if j // size != s // size]
        touched = [
            (w, [triple(j, src[j]) for j in slot])
            for w, slot in slots
            if any(src[j] != j for j in slot)
        ]
        table[move] = (operator.itemgetter(*src), crossing, touched)
    return table


def initial_value(state: State, n: int, objective: Objective = "stickers") -> int:
    if objective == "edges_first":
        return edges_objective(state)
    size = n * n
    return sum(
        state[f * size:(f + 1) * size].count(state[f * size + size // 2]) for f in range(6)
    )


def move_delta(state: State, crossing: list[Triple], touched: list[SlotCheck]) -> int:
    """Change in the objective from applying the move these tables belong to."""
    delta = 0
    for j, s, centre in crossing:
        colour = state[centre]
        delta += (state[s] == colour) - (state[j] == colour)
    for weight, slot in touched:
        before = all(state[j] == state[c] for j, _, c in slot)
        after = all(state[s] == state[c] for _, s, c in slot)
        delta += weight * (after - before)
    return delta


def best_within(
    table: MoveTable,
    state: State,
    count: int,
    depth: int,
    last_face: str,
    axis_run: int | None = None,
    top: bool = True,
    budget: int | None = None,
) -> tuple[int, set[str]]:
    """Best matching count reachable in 1..depth steps, and the first steps that reach it.

    Steps are the table's keys: face turns, plus any macros (several turns, space
    separated). Macros are never pruned and a face turn after one is never pruned.
    budget: at the top, the turns left; longer first steps are skipped.

    top: this call chooses the first move (last_face is then the last committed move).
    axis_run: below the top, the axis every searched move so far is on, or None once
    the moves have left a single axis.

    A pruned sequence ...D U is reached as ...U D with the same first move, so the set
    of best first moves matches an unpruned search. The exception is a prefix that is
    all on one axis: there the reordered moves merge into the first move
    (D U D2 U' == D'), changing it, so nothing is pruned until the axis changes.
    """
    best = -1
    firsts: set[str] = set()
    for move, (apply, crossing, touched) in table.items():
        if " " in move:
            if top and budget is not None and move.count(" ") + 1 > budget:
                continue
            child_face, child_run = "", None
        else:
            if move[0] == last_face:
                continue
            axis = _AXIS[move[0]]
            if not top and axis_run is None and _PARTNER_BEFORE.get(last_face) == move[0]:
                continue
            child_face, child_run = move[0], axis if top or axis_run == axis else None
        child_count = count + move_delta(state, crossing, touched)
        reached = child_count
        if depth > 1:
            deeper = best_within(
                table, apply(state), child_count, depth - 1, child_face, child_run, False
            )[0]
            reached = max(reached, deeper)
        if reached > best:
            best, firsts = reached, {move}
        elif reached == best:
            firsts.add(move)
    return best, firsts


def make_greedy(
    depth: int, objective: Objective = "stickers", macros: MacroSet = "none"
) -> Algorithm:
    """macros: also search that macro library (see MacroSet) as single steps; move_limit still
    counts turns, and the returned moves are the individual turns."""

    def greedy(cube: Cube, move_limit: int, rng: random.Random) -> list[str]:
        bases = {"none": [], "macros": BASE_MACROS, "macros_short": SHORT_MACROS}[macros]
        table = move_table(cube.n, objective, macro_library(cube.n, bases))
        moves: list[str] = []
        last_face = ""
        state: State = tuple(cube.facelets())
        current = initial_value(state, cube.n, objective)
        while len(moves) < move_limit:
            # Never look further than the moves the limit still allows.
            horizon = min(depth, move_limit - len(moves))
            best, firsts = best_within(
                table, state, current, horizon, last_face, budget=move_limit - len(moves)
            )
            if best <= current:
                break
            move = rng.choice(sorted(firsts))
            state = table[move][0](state)
            moves.extend(move.split())
            last_face = "" if " " in move else move[0]
            current = initial_value(state, cube.n, objective)
        return moves

    greedy.__name__ = (
        f"greedy_depth{depth}"
        + ("" if objective == "stickers" else f"_{objective}")
        + ("" if macros == "none" else f"_{macros}")
    )
    return greedy


if __name__ == "__main__":
    depth = int(sys.argv[1]) if len(sys.argv) > 1 else 2
    limit = int(sys.argv[2]) if len(sys.argv) > 2 else 20
    objective: Objective = "edges_first" if sys.argv[3:4] == ["edges_first"] else "stickers"
    macros: MacroSet = "none"
    if sys.argv[4:5] in (["macros"], ["macros_short"]):
        macros = "macros" if sys.argv[4] == "macros" else "macros_short"
    suffix = "" if limit == 20 else f"_limit{limit}"
    if objective != "stickers":
        suffix += f"_{objective}"
    if macros != "none":
        suffix += f"_{macros}"
    run_experiment(
        make_greedy(depth, objective, macros),
        edges_first if objective == "edges_first" else sticker_fraction,
        attempts=100,
        move_limit=limit,
        start="random:25",
        seed=42,
        out=CUBE_DIR / "results" / f"greedy_depth{depth}{suffix}.json",
    )
