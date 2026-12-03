"""The opt-in expansion trace must be exact and must not change any recorded metric."""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from search import ALGO_LABEL, run_algo  # noqa: E402
from universe import generate_universe, pick_start_goal  # noqa: E402
from test_search import manual_universe  # noqa: E402

BEST_FIRST = ("ucs", "greedy", "astar", "astar_h0", "astar_w2")


def instances():
    for seed in range(12):
        for n, hz in ((60, "uniform"), (300, "heavy"), (500, "exponential"), (200, "constant")):
            U = generate_universe(n, seed, hazard=hz, obstacle_frac=0.2)
            s, g = pick_start_goal(U, seed)
            yield U, s, g
    # unreachable goal
    yield manual_universe([(0, 0, 0), (10, 0, 0), (500, 500, 500)], [(0, 1, 1.0)]), 0, 2


class TestTrace(unittest.TestCase):
    def test_trace_length_equals_expanded(self):
        for U, s, g in instances():
            for name in ALGO_LABEL:
                r = run_algo(name, U, s, g, record_trace=True)
                self.assertEqual(len(r.trace), r.expanded, name)

    def test_trace_off_by_default(self):
        U = generate_universe(100, 1)
        s, g = pick_start_goal(U, 1)
        for name in ALGO_LABEL:
            self.assertEqual(run_algo(name, U, s, g).trace, [])

    def test_metrics_unchanged_by_tracing(self):
        for U, s, g in instances():
            for name in ALGO_LABEL:
                a = run_algo(name, U, s, g)
                b = run_algo(name, U, s, g, record_trace=True)
                self.assertEqual((a.found, a.cost, a.hops, a.expanded, a.generated,
                                  a.max_frontier, a.path),
                                 (b.found, b.cost, b.hops, b.expanded, b.generated,
                                  b.max_frontier, b.path), name)

    def test_trace_structure(self):
        for U, s, g in instances():
            for name in ALGO_LABEL:
                r = run_algo(name, U, s, g, record_trace=True)
                nodes = [e[0] for e in r.trace]
                self.assertEqual(len(nodes), len(set(nodes)), name)       # each node expanded once
                if r.trace:
                    self.assertEqual(nodes[0], s)
                    self.assertLessEqual(max(e[2] for e in r.trace), r.max_frontier)
                    for _, _, f, kids in r.trace:
                        self.assertGreaterEqual(f, 0)
                        self.assertEqual(len(kids), len(set(kids)))
                if r.found and name in BEST_FIRST:
                    self.assertEqual(nodes[-1], g)
                    self.assertAlmostEqual(r.trace[-1][1], r.cost, places=9)

    def test_children_account_for_generated(self):
        for U, s, g in instances():
            for name in BEST_FIRST:
                r = run_algo(name, U, s, g, record_trace=True)
                self.assertEqual(1 + sum(len(e[3]) for e in r.trace), r.generated, name)


if __name__ == "__main__":
    unittest.main()
