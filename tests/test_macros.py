from __future__ import annotations

import random
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "experiments"))

from cubesim import Cube, random_scramble, sequence_sources  # noqa: E402
from greedy import initial_value, make_greedy, move_delta, move_table  # noqa: E402
from macros import invert, macro_library  # noqa: E402


class MacroTest(unittest.TestCase):
    def test_library_is_distinct_and_closed_under_inverse(self) -> None:
        library = macro_library()
        perms = {sequence_sources(m.split()) for m in library}
        self.assertEqual(len(perms), len(library))
        for macro in library:
            self.assertIn(sequence_sources(invert(macro.split())), perms)
            identity = sequence_sources(macro.split() + invert(macro.split()))
            self.assertEqual(identity, tuple(range(54)))

    def test_table_matches_replay_and_delta(self) -> None:
        library = macro_library()
        table = move_table(3, "edges_first", library)
        rng = random.Random(7)
        for macro in library:
            cube = Cube()
            cube.apply_all(" ".join(random_scramble(20, rng)))
            state = tuple(cube.facelets())
            apply, crossing, touched = table[macro]
            for turn in macro.split():
                cube.apply(turn)
            self.assertEqual("".join(apply(state)), cube.facelets(), macro)
            expected = initial_value(tuple(cube.facelets()), 3, "edges_first")
            got = initial_value(state, 3, "edges_first") + move_delta(state, crossing, touched)
            self.assertEqual(got, expected, macro)

    def test_greedy_with_macros_respects_turn_limit(self) -> None:
        greedy = make_greedy(1, "edges_first", macros="macros")
        for seed in range(3):
            rng = random.Random(seed)
            cube = Cube()
            cube.apply_all(" ".join(random_scramble(25, rng)))
            moves = greedy(cube, 13, rng)
            self.assertLessEqual(len(moves), 13)
            self.assertTrue(all(" " not in m for m in moves))


if __name__ == "__main__":
    unittest.main()
