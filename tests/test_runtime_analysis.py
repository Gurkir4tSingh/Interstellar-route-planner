"""Tests for runtime_analysis.py: the statistics helpers and the summary maths (no timing involved)."""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import runtime_analysis as ra  # noqa: E402


class TestStats(unittest.TestCase):
    def test_t_critical_values(self):
        # standard two-sided 95% Student-t table values
        for df, expected in ((9, 2.262), (19, 2.093), (29, 2.045), (99, 1.984)):
            self.assertAlmostEqual(ra.t_crit(df), expected, delta=0.003)

    def test_mean_ci_symmetric_and_contains_mean(self):
        m, lo, hi = ra.mean_ci([1.0, 2.0, 3.0, 4.0, 5.0])
        self.assertAlmostEqual(m, 3.0)
        self.assertAlmostEqual(m - lo, hi - m)
        self.assertLess(lo, m)
        self.assertGreater(hi, m)

    def test_mean_ci_single_value(self):
        self.assertEqual(ra.mean_ci([7.0]), (7.0, 7.0, 7.0))


class TestSummary(unittest.TestCase):
    def _rows(self):
        rows = []
        for n in ra.SIZES:
            for seed in range(3):
                base = dict(n=n, seed=seed, found=1, cost=1.0, time_cv_pct=1.0, time_median_ms=0.0)
                # UCS: expands 100, takes 1.0 ms.  A*: half the expansions, 0.6 ms of which 0.1 is set-up.
                rows.append(dict(base, algo="ucs", expanded=100, time_min_ms=1.0, heuristic_setup_ms=0.0))
                rows.append(dict(base, algo="greedy", expanded=10, time_min_ms=0.2, heuristic_setup_ms=0.1))
                rows.append(dict(base, algo="astar", expanded=50, time_min_ms=0.6, heuristic_setup_ms=0.1))
                rows.append(dict(base, algo="bfs", expanded=90, time_min_ms=0.3, heuristic_setup_ms=0.0))
        return rows

    def test_ratios_and_per_expansion_cost(self):
        S = ra.summarize(self._rows())
        a = next(r for r in S["rows"] if r["n"] == 1000 and r["algo"] == "astar")
        self.assertAlmostEqual(a["time_pct_of_ucs"], 60.0)
        self.assertAlmostEqual(a["time_pct_of_ucs_total"], 60.0)
        self.assertAlmostEqual(a["exp_pct_of_ucs"], 50.0)
        self.assertAlmostEqual(a["us_per_expansion"], 12.0)          # 0.6 ms / 50 expansions
        self.assertAlmostEqual(a["heuristic_setup_pct_of_time"], 100 * 0.1 / 0.6)
        u = next(r for r in S["rows"] if r["n"] == 1000 and r["algo"] == "ucs")
        self.assertEqual(u["heuristic_setup_pct_of_time"], 0.0)

    def test_unsolved_instances_are_excluded(self):
        rows = self._rows()
        for r in rows:
            if r["seed"] == 2:
                r["found"] = 0
        S = ra.summarize(rows)
        self.assertTrue(all(r["instances"] == 2 for r in S["rows"]))

    def test_scaling_exponent_of_linear_times_is_one(self):
        rows = []
        for n in ra.SIZES:
            for algo in ra.ALGOS:
                rows.append(dict(n=n, seed=0, algo=algo, found=1, expanded=n, cost=1.0,
                                 time_min_ms=n / 1000.0, time_median_ms=n / 1000.0, time_cv_pct=0.0,
                                 heuristic_setup_ms=0.0))
        S = ra.summarize(rows)
        for algo in ra.ALGOS:
            self.assertAlmostEqual(S["scaling"][algo]["exponent"], 1.0, places=6)
            self.assertAlmostEqual(S["scaling"][algo]["r2"], 1.0, places=6)


if __name__ == "__main__":
    unittest.main()
