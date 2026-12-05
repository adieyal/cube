"""Genetic algorithm over fixed-length move sequences.

Usage: python3 experiments/genetic.py [population] [generations] [move_limit]
                                      [stickers|edges_first]
       (defaults: population 100, generations 200, limit 40, stickers)

Each individual is a sequence of `move_limit` face turns. Fitness is the best objective
reached at any point along the sequence (as in anneal.py). Each generation keeps the
ELITE best unchanged and fills the rest with children: two parents picked by tournament,
one-point crossover (a prefix of one parent joined to the suffix of the other), then each
move replaced by a random face turn with probability 1/move_limit. The best individual
ever seen is returned, cut at the first point reaching its best score.
"""

from __future__ import annotations

import random
import sys
from dataclasses import dataclass
from pathlib import Path

CUBE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(CUBE_DIR))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from anneal import replay_from  # noqa: E402
from cubesim import Cube  # noqa: E402
from edges_first import edges_first  # noqa: E402
from greedy import FACE_TURNS, Objective, State, initial_value, move_table  # noqa: E402
from harness import Algorithm, run_experiment  # noqa: E402
from random_walk import sticker_fraction  # noqa: E402

TOURNAMENT = 3
ELITE = 2


@dataclass
class Individual:
    seq: list[str]
    states: list[State]  # states[i]: position after i moves
    values: list[int]  # values[i]: objective after i moves
    fitness: int


def make_genetic(population: int, generations: int, objective: Objective = "stickers") -> Algorithm:
    def genetic(cube: Cube, move_limit: int, rng: random.Random) -> list[str]:
        table = move_table(cube.n, objective)
        start: State = tuple(cube.facelets())
        start_value = initial_value(start, cube.n, objective)

        def build(seq: list[str], parent: Individual | None, same_until: int) -> Individual:
            """Score seq, reusing parent's positions for its first same_until moves."""
            if parent is None:
                same_until = 0
            states: list[State] = [start] * (move_limit + 1)
            values = [start_value] * (move_limit + 1)
            if parent is not None:
                states[: same_until + 1] = parent.states[: same_until + 1]
                values[: same_until + 1] = parent.values[: same_until + 1]
            replay_from(table, seq, states, values, same_until)
            return Individual(seq, states, values, max(values))

        def pick(scored: list[Individual]) -> Individual:
            return max(rng.sample(scored, TOURNAMENT), key=lambda ind: ind.fitness)

        pool = [[rng.choice(FACE_TURNS) for _ in range(move_limit)] for _ in range(population)]
        scored = sorted((build(s, None, 0) for s in pool), key=lambda ind: -ind.fitness)
        best = scored[0]

        for _ in range(generations):
            children = scored[:ELITE]
            while len(children) < population:
                a, b = pick(scored), pick(scored)
                cut = rng.randrange(1, move_limit) if move_limit > 1 else 0
                child = a.seq[:cut] + b.seq[cut:]
                same_until = cut  # child matches parent a for its first `cut` moves
                for i in range(move_limit):
                    if rng.random() < 1 / move_limit:
                        child[i] = rng.choice(FACE_TURNS)
                        if i < same_until and child[i] != a.seq[i]:
                            same_until = i
                children.append(build(child, a, same_until))
            scored = sorted(children, key=lambda ind: -ind.fitness)
            if scored[0].fitness > best.fitness:
                best = scored[0]

        return best.seq[: best.values.index(best.fitness)]

    genetic.__name__ = "genetic" + ("" if objective == "stickers" else f"_{objective}")
    return genetic


if __name__ == "__main__":
    population = int(sys.argv[1]) if len(sys.argv) > 1 else 100
    generations = int(sys.argv[2]) if len(sys.argv) > 2 else 200
    limit = int(sys.argv[3]) if len(sys.argv) > 3 else 40
    objective: Objective = "edges_first" if sys.argv[4:5] == ["edges_first"] else "stickers"
    name = f"genetic_p{population}_g{generations}_l{limit}"
    if objective != "stickers":
        name += f"_{objective}"
    run_experiment(
        make_genetic(population, generations, objective),
        edges_first if objective == "edges_first" else sticker_fraction,
        attempts=100,
        move_limit=limit,
        start="random:25",
        seed=42,
        out=CUBE_DIR / "results" / f"{name}.json",
    )
