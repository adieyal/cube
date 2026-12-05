"""N×N×N cube simulator following FORMAT.md (WCA move semantics).

The state is a tuple of 6·N² colour letters in facelet order (see `facelets`).
Each move is a precomputed permutation of that tuple, cached per size and token.
"""

from __future__ import annotations

import operator
import random
import re
from collections.abc import Callable

FACE_ORDER = "URFDLB"
# Face letter -> (axis, sign); axis 0 = x (R), 1 = y (U), 2 = z (F).
FACE_AXIS: dict[str, tuple[int, int]] = {
    "U": (1, 1), "D": (1, -1),
    "R": (0, 1), "L": (0, -1),
    "F": (2, 1), "B": (2, -1),
}
SUFFIX_TURNS: dict[str, int] = {"": 1, "'": -1, "2": 2, "2'": -2}
SLICE_FACE: dict[str, str] = {"M": "L", "E": "D", "S": "F"}
ROTATION_FACE: dict[str, str] = {"x": "R", "y": "U", "z": "F"}

_MOVE_RE = re.compile(
    r"(?:([0-9]*)([URFDLB])(w?)|([0-9]*)([urfdlb])|([MES])|([xyz]))(2'|2|'|)"
)
_TOKEN_RE = re.compile(r"\)[^\s()]*|\(|[^\s()]+")
_CLOSE_RE = re.compile(r"\)([1-9][0-9]*)?")
_COMMENT_RE = re.compile(r"//.*")

Vec = tuple[int, int, int]
Permute = Callable[[tuple[str, ...]], tuple[str, ...]]


def _sticker_geometry(n: int) -> list[tuple[Vec, Vec]]:
    """(cubie position, outward normal) for each facelet index, in contract order."""
    m = n - 1
    out: list[tuple[Vec, Vec]] = []
    for face in FACE_ORDER:
        for r in range(n):
            for c in range(n):
                a, b = -m + 2 * c, m - 2 * r  # a: left->right, b: top->bottom
                if face == "U":
                    out.append(((a, m, -m + 2 * r), (0, 1, 0)))
                elif face == "R":
                    out.append(((m, b, m - 2 * c), (1, 0, 0)))
                elif face == "F":
                    out.append(((a, b, m), (0, 0, 1)))
                elif face == "D":
                    out.append(((a, -m, m - 2 * r), (0, -1, 0)))
                elif face == "L":
                    out.append(((-m, b, a), (-1, 0, 0)))
                else:  # B
                    out.append(((m - 2 * c, b, -m), (0, 0, -1)))
    return out


def cubie_positions(n: int = 3) -> list[Vec]:
    """The cubie each facelet index belongs to (facelets sharing a position form a piece)."""
    return [position for position, _ in _sticker_geometry(n)]


def _rotate(v: Vec, axis: int, turns: int) -> Vec:
    """Rotate v by `turns` quarter turns counter-clockwise about the +axis."""
    x, y, z = v
    for _ in range(turns % 4):
        if axis == 0:
            y, z = -z, y
        elif axis == 1:
            x, z = z, -x
        else:
            x, y = -y, x
    return (x, y, z)


def _parse_move(token: str, n: int) -> tuple[str, list[int], int]:
    """Return (face, layers counted from that face starting at 1, quarter turns)."""
    match = _MOVE_RE.fullmatch(re.sub("[’‘′`]", "'", token))
    if match is None:
        raise ValueError(f"invalid move token: {token!r}")
    outer_num, outer, wide, lower_num, lower, slice_, rotation, suffix = match.groups()
    if outer and wide:
        depth = int(outer_num) if outer_num else 2
        if not 2 <= depth <= n - 1:
            raise ValueError(f"invalid move token: {token!r}")
        face, layers = outer, list(range(1, depth + 1))
    elif outer:
        layer = int(outer_num) if outer_num else 1
        if not 1 <= layer <= n - 1:
            raise ValueError(f"invalid move token: {token!r}")
        face, layers = outer, [layer]
    elif lower:
        if lower_num or n < 3:
            raise ValueError(f"invalid move token: {token!r}")
        face, layers = lower.upper(), [1, 2]
    elif slice_:
        if n % 2 == 0:
            raise ValueError(f"invalid move token: {token!r}")
        face, layers = SLICE_FACE[slice_], list(range(2, n))
    else:
        face, layers = ROTATION_FACE[rotation], list(range(1, n + 1))
    if not layers:
        raise ValueError(f"invalid move token: {token!r}")
    return face, layers, SUFFIX_TURNS[suffix]


def _build_permutation(token: str, n: int) -> Permute:
    return operator.itemgetter(*move_sources(token, n))


def move_sources(token: str, n: int = 3) -> tuple[int, ...]:
    """For each facelet index j, the index whose sticker lands on j after `token`."""
    face, layers, q = _parse_move(token, n)
    axis, sign = FACE_AXIS[face]
    turns = -q * sign  # clockwise as seen from the face = negative about +axis
    geometry = _sticker_geometry(n)
    index = {g: i for i, g in enumerate(geometry)}
    perm = list(range(len(geometry)))
    for i, (p, nrm) in enumerate(geometry):
        if (n - 1 - p[axis] * sign) // 2 + 1 in layers:
            perm[index[(_rotate(p, axis, turns), _rotate(nrm, axis, turns))]] = i
    return tuple(perm)


def sequence_sources(tokens: list[str], n: int = 3) -> tuple[int, ...]:
    """move_sources for the moves applied in order."""
    src = tuple(range(6 * n * n))
    for token in tokens:
        src = tuple(src[i] for i in move_sources(token, n))
    return src


_PERMUTATIONS: dict[int, dict[str, Permute]] = {}


def _permutation(token: str, n: int) -> Permute:
    table = _PERMUTATIONS.setdefault(n, {})
    perm = table.get(token)
    if perm is None:
        perm = _build_permutation(token, n)
        table[token] = perm
    return perm


def expand_sequence(seq: str, n: int = 3) -> list[str]:
    """Expand comments, groups and repeats into a flat list of validated move tokens."""
    stack: list[list[str]] = [[]]
    for token in _TOKEN_RE.findall(_COMMENT_RE.sub("", seq)):
        if token == "(":
            stack.append([])
        elif token[0] == ")":
            closing = _CLOSE_RE.fullmatch(token)
            if closing is None or len(stack) == 1:
                raise ValueError(f"invalid move token: {token!r}")
            group = stack.pop()
            stack[-1].extend(group * int(closing.group(1) or 1))
        else:
            _permutation(token, n)  # validates
            stack[-1].append(token)
    if len(stack) > 1:
        raise ValueError("invalid move token: '(' (unclosed group)")
    return stack[0]


class Cube:
    def __init__(self, n: int = 3) -> None:
        self.n = n
        self._state: tuple[str, ...] = tuple(
            face for face in FACE_ORDER for _ in range(n * n)
        )

    def apply(self, token: str) -> None:
        self._state = _permutation(token, self.n)(self._state)

    def apply_all(self, seq: str) -> None:
        for token in expand_sequence(seq, self.n):
            self.apply(token)

    def copy(self) -> Cube:
        other = Cube.__new__(Cube)
        other.n = self.n
        other._state = self._state
        return other

    def is_solved(self) -> bool:
        size = self.n * self.n
        state = self._state
        return all(
            len(set(state[f * size:(f + 1) * size])) == 1 for f in range(6)
        )

    @property
    def faces(self) -> dict[str, list[list[str]]]:
        """Each face as rows of colour letters, viewed as in the facelet contract."""
        n = self.n
        size = n * n
        return {
            face: [
                list(self._state[f * size + r * n:f * size + (r + 1) * n])
                for r in range(n)
            ]
            for f, face in enumerate(FACE_ORDER)
        }

    def facelets(self) -> str:
        return "".join(self._state)


def random_scramble(length: int, rng: random.Random, N: int = 3) -> list[str]:
    """Random face turns: no face twice in a row, no three in a row on one axis.

    Only outer face turns are used, so the moves are valid for every N >= 2.
    """
    faces = "UDRLFB"  # same order as the viewer's FACES keys
    suffixes = ("", "'", "2")
    out: list[str] = []
    picked: list[tuple[str, int]] = []
    while len(out) < length:
        face = faces[rng.randrange(len(faces))]
        axis = FACE_AXIS[face][0]
        if picked and picked[-1][0] == face:
            continue
        if len(picked) >= 2 and picked[-1][1] == axis and picked[-2][1] == axis:
            continue
        out.append(face + suffixes[rng.randrange(len(suffixes))])
        picked.append((face, axis))
    return out
