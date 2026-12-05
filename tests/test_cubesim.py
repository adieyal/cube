from __future__ import annotations

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import random  # noqa: E402

from cubesim import Cube, random_scramble  # noqa: E402

SOLVED = "UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB"
BASES_3X3 = (
    [f for f in "UDLRFB"]
    + [f"1{f}" for f in "UDLRFB"]
    + [f"2{f}" for f in "UDLRFB"]
    + [f"{f}w" for f in "UDLRFB"]
    + [f"2{f}w" for f in "UDLRFB"]
    + list("udlrfb")
    + list("MES")
    + list("xyz")
)
SUFFIXES = ["", "'", "2", "2'"]


def state(seq: str) -> str:
    cube = Cube()
    cube.apply_all(seq)
    return cube.facelets()


class IdentityTests(unittest.TestCase):
    def test_solved_facelets(self) -> None:
        cube = Cube()
        self.assertEqual(cube.facelets(), SOLVED)
        self.assertTrue(cube.is_solved())

    def test_every_move_four_times_is_identity(self) -> None:
        for base in BASES_3X3:
            for suffix in SUFFIXES:
                move = base + suffix
                with self.subTest(move=move):
                    self.assertNotEqual(state(move), SOLVED)
                    self.assertEqual(state(" ".join([move] * 4)), SOLVED)

    def test_move_then_inverse_is_identity(self) -> None:
        for base in BASES_3X3:
            with self.subTest(base=base):
                self.assertEqual(state(f"{base} {base}'"), SOLVED)
                self.assertEqual(state(f"{base}2 {base}2'"), SOLVED)

    def test_double_suffix_forms_agree(self) -> None:
        for base in BASES_3X3:
            with self.subTest(base=base):
                self.assertEqual(state(f"{base}2"), state(f"{base}2'"))
                self.assertEqual(state(f"{base}2"), state(f"{base} {base}"))

    def test_sexy_move_six_times(self) -> None:
        self.assertEqual(state("(R U R' U')6"), SOLVED)
        self.assertNotEqual(state("(R U R' U')5"), SOLVED)

    def test_format_identities(self) -> None:
        self.assertEqual(state("x"), state("R M' L'"))
        self.assertEqual(state("y"), state("U E' D'"))
        self.assertEqual(state("z"), state("F S B'"))
        self.assertEqual(state("r"), state("R M'"))
        self.assertEqual(state("r"), state("Rw"))
        self.assertEqual(state("M"), state("2L"))
        self.assertEqual(state("R"), state("1R"))
        self.assertEqual(state("Rw"), state("2Rw"))

    def test_rotation_is_solved_but_not_identity(self) -> None:
        cube = Cube()
        cube.apply_all("x y")
        self.assertTrue(cube.is_solved())
        self.assertNotEqual(cube.facelets(), SOLVED)

    def test_scrambled_is_not_solved(self) -> None:
        cube = Cube()
        cube.apply("R")
        self.assertFalse(cube.is_solved())


class StickerTests(unittest.TestCase):
    def test_after_r(self) -> None:
        cube = Cube()
        cube.apply("R")
        self.assertEqual([row[2] for row in cube.faces["U"]], ["F", "F", "F"])
        self.assertEqual([row[0] for row in cube.faces["U"]], ["U", "U", "U"])

    def test_after_m(self) -> None:
        cube = Cube()
        cube.apply("M")
        self.assertEqual([row[1] for row in cube.faces["U"]], ["B", "B", "B"])
        self.assertEqual([row[1] for row in cube.faces["F"]], ["U", "U", "U"])

    def test_after_y(self) -> None:
        cube = Cube()
        cube.apply("y")
        self.assertEqual(cube.faces["F"], [["R"] * 3] * 3)

    def test_facelets_contract_after_r(self) -> None:
        # U right column <- F, F right column <- D, B left column <- U (as viewed).
        self.assertEqual(
            state("R"),
            "UUFUUFUUF" "RRRRRRRRR" "FFDFFDFFD" "DDBDDBDDB" "LLLLLLLLL" "UBBUBBUBB",
        )


class ParsingTests(unittest.TestCase):
    def assert_invalid(self, seq: str, token: str, n: int = 3) -> None:
        with self.assertRaises(ValueError) as ctx:
            Cube(n).apply_all(seq)
        self.assertIn(repr(token), str(ctx.exception))

    def test_format_error_examples(self) -> None:
        for token in ["Q", "R3", "R''", "3R", "3Rw", "1Rw", "3r"]:
            with self.subTest(token=token):
                self.assert_invalid(f"R {token} U", token)
                with self.assertRaises(ValueError):
                    Cube().apply(token)
        self.assert_invalid("M", "M", n=4)
        self.assert_invalid("(R U", "(")
        self.assert_invalid("R U)", ")")
        self.assert_invalid("(R U)'", ")'")
        self.assert_invalid("(R U)0", ")0")

    def test_invalid_sequence_leaves_cube_unchanged(self) -> None:
        cube = Cube()
        with self.assertRaises(ValueError):
            cube.apply_all("R U Q")
        self.assertEqual(cube.facelets(), SOLVED)

    def test_comments_groups_and_quotes(self) -> None:
        self.assertEqual(state("R U // comment F\nR'"), state("R U R'"))
        self.assertEqual(state("(R (U F)2)2"), state("R U F U F R U F U F"))
        self.assertEqual(state("(R U)"), state("R U"))
        self.assertEqual(state("R’"), state("R'"))

    def test_copy_is_independent(self) -> None:
        cube = Cube()
        other = cube.copy()
        other.apply("R")
        self.assertEqual(cube.facelets(), SOLVED)


class ScrambleTests(unittest.TestCase):
    def test_rules(self) -> None:
        axis = {"U": 1, "D": 1, "R": 0, "L": 0, "F": 2, "B": 2}
        moves = random_scramble(2000, random.Random(1))
        self.assertEqual(len(moves), 2000)
        for i, move in enumerate(moves):
            self.assertIn(move[1:], ("", "'", "2"))
            if i >= 1:
                self.assertNotEqual(move[0], moves[i - 1][0])
            if i >= 2:
                self.assertFalse(
                    axis[move[0]] == axis[moves[i - 1][0]] == axis[moves[i - 2][0]]
                )

    def test_deterministic(self) -> None:
        self.assertEqual(
            random_scramble(25, random.Random(7)), random_scramble(25, random.Random(7))
        )


if __name__ == "__main__":
    unittest.main()
