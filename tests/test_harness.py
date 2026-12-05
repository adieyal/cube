from __future__ import annotations

import io
import json
import random
import re
import sys
import tempfile
import unittest
from contextlib import redirect_stderr
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from cubesim import Cube, random_scramble  # noqa: E402
from harness import run_experiment  # noqa: E402

FACES = "UDRLFB"


def walk(cube: Cube, move_limit: int, rng: random.Random) -> list[str]:
    return [rng.choice(FACES) + rng.choice(("", "'", "2")) for _ in range(move_limit)]


def solved_faces(cube: Cube) -> float:
    return sum(len(set(rows[0] + rows[1] + rows[2])) == 1 for rows in cube.faces.values())


def attempt_seeds(seed: int, count: int) -> list[int]:
    master = random.Random(seed)
    return [master.getrandbits(32) for _ in range(count)]


class HarnessTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def run_quiet(self, out: Path, **kwargs: object) -> dict[str, object]:
        args: dict[str, object] = {
            "algorithm": walk, "score": solved_faces, "attempts": 5,
            "move_limit": 7, "start": "random:10", "seed": 3, "out": out,
            # In-process, so tests can observe calls through closures; parallel runs
            # are covered by test_parallel_matches_serial.
            "workers": 1,
        }
        args.update(kwargs)
        with redirect_stderr(io.StringIO()):
            run_experiment(**args)  # type: ignore[arg-type]
        return json.loads(out.read_text())

    def test_deterministic_apart_from_timestamp(self) -> None:
        a, b = self.dir / "a.json", self.dir / "nested" / "b.json"
        self.run_quiet(a)
        self.run_quiet(b)
        stamp = re.compile(r'"timestamp":"[^"]*"')
        self.assertEqual(stamp.sub("", a.read_text()), stamp.sub("", b.read_text()))

    def test_parallel_matches_serial(self) -> None:
        a, b = self.dir / "serial.json", self.dir / "parallel.json"
        serial = self.run_quiet(a, attempts=12)
        parallel = self.run_quiet(b, attempts=12, workers=4)
        self.assertEqual(serial["attempts"], parallel["attempts"])

    def test_parallel_error_names_attempt(self) -> None:
        bad_seed = attempt_seeds(3, 6)[4]

        def fail_on_seed(cube: Cube, move_limit: int, rng: random.Random) -> list[str]:
            # Workers don't share state, so fail on the attempt's start position instead.
            start = Cube()
            start.apply_all(" ".join(random_scramble(10, random.Random(bad_seed))))
            if cube.facelets() == start.facelets():
                raise KeyError("kaput")
            return []

        out = self.dir / "r.json"
        with self.assertRaises(RuntimeError) as ctx:
            self.run_quiet(out, algorithm=fail_on_seed, attempts=6, workers=3)
        self.assertIn(f"attempt 4 (seed {bad_seed})", str(ctx.exception))
        self.assertFalse(out.exists())

    def test_header_and_seeds(self) -> None:
        data = self.run_quiet(self.dir / "r.json")
        self.assertEqual(data["format"], "cube-experiment/1")
        experiment = data["experiment"]
        self.assertEqual(experiment["algorithm"], "walk")  # type: ignore[index]
        self.assertEqual(experiment["score"], "solved_faces")  # type: ignore[index]
        self.assertRegex(experiment["timestamp"], r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$")  # type: ignore[index]
        seeds = [a["seed"] for a in data["attempts"]]  # type: ignore[union-attr, index]
        self.assertEqual(seeds, attempt_seeds(3, 5))

    def test_scores_length_and_replay(self) -> None:
        data = self.run_quiet(self.dir / "r.json")
        for attempt in data["attempts"]:  # type: ignore[union-attr]
            self.assertEqual(len(attempt["scramble"].split()), 10)
            self.assertEqual(len(attempt["moves"]), 7)
            self.assertEqual(len(attempt["scores"]), len(attempt["moves"]) + 1)
            cube = Cube()
            cube.apply_all(attempt["scramble"])
            scores = [solved_faces(cube)]
            for move in attempt["moves"]:
                cube.apply(move)
                scores.append(solved_faces(cube))
            self.assertEqual(scores, attempt["scores"])
            self.assertEqual(cube.facelets(), attempt["final"])

    def test_fixed_start(self) -> None:
        def nothing(cube: Cube, move_limit: int, rng: random.Random) -> list[str]:
            return []

        data = self.run_quiet(
            self.dir / "r.json", algorithm=nothing, start="R   U\n F2", attempts=2
        )
        expected = Cube()
        expected.apply_all("R U F2")
        for attempt in data["attempts"]:  # type: ignore[union-attr]
            self.assertEqual(attempt["scramble"], "R U F2")
            self.assertEqual(attempt["final"], expected.facelets())
            self.assertEqual(len(attempt["scores"]), 1)

    def test_algorithm_sees_start_cube(self) -> None:
        seen: list[str] = []

        def record(cube: Cube, move_limit: int, rng: random.Random) -> list[str]:
            seen.append(cube.facelets())
            cube.apply("R")  # mutating the copy must not affect the replay
            return []

        data = self.run_quiet(self.dir / "r.json", algorithm=record, start="U F")
        expected = Cube()
        expected.apply_all("U F")
        self.assertEqual(seen, [expected.facelets()] * 5)
        self.assertEqual(data["attempts"][0]["final"], expected.facelets())  # type: ignore[index]

    def assert_stops_at_attempt_2(self, problem: str, **kwargs: object) -> None:
        out = self.dir / "r.json"
        with self.assertRaises(RuntimeError) as ctx:
            self.run_quiet(out, **kwargs)
        message = str(ctx.exception)
        self.assertIn(f"attempt 2 (seed {attempt_seeds(3, 3)[2]})", message)
        self.assertIn(problem, message)
        self.assertFalse(out.exists())

    def test_algorithm_raises(self) -> None:
        calls: list[int] = []

        def boom(cube: Cube, move_limit: int, rng: random.Random) -> list[str]:
            calls.append(1)
            if len(calls) == 3:
                raise KeyError("kaput")
            return ["R"]

        self.assert_stops_at_attempt_2("kaput", algorithm=boom)
        self.assertEqual(len(calls), 3)

    def test_too_many_moves(self) -> None:
        calls: list[int] = []

        def greedy(cube: Cube, move_limit: int, rng: random.Random) -> list[str]:
            calls.append(1)
            return ["R"] * (move_limit + (1 if len(calls) == 3 else 0))

        self.assert_stops_at_attempt_2("returned 8 moves, limit is 7", algorithm=greedy)

    def test_invalid_token(self) -> None:
        calls: list[int] = []

        def bad(cube: Cube, move_limit: int, rng: random.Random) -> list[str]:
            calls.append(1)
            return ["R", "Q" if len(calls) == 3 else "U"]

        self.assert_stops_at_attempt_2("'Q'", algorithm=bad)

    def test_score_raises(self) -> None:
        calls: list[int] = []

        def fragile(cube: Cube) -> float:
            calls.append(1)
            if len(calls) == 2 * 8 + 4:  # fourth score of attempt 2
                raise ZeroDivisionError("score broke")
            return 0.0

        self.assert_stops_at_attempt_2("score broke", score=fragile)


if __name__ == "__main__":
    unittest.main()
