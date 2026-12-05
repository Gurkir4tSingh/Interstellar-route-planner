"""The hazard multiplier is a decimal between 1 and 10 (TA request): range, decimals, and paired maps."""
import os
import sys
import unittest

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from universe import HAZARD_MODES, generate_universe, sample_hazard  # noqa: E402


class TestHazardRange(unittest.TestCase):
    def test_every_mode_stays_within_1_and_10_with_one_decimal(self):
        for mode in HAZARD_MODES:
            h = sample_hazard(np.random.default_rng(1), mode, 20000)
            self.assertGreaterEqual(h.min(), 1.0, mode)
            self.assertLessEqual(h.max(), 10.0, mode)
            self.assertTrue(np.allclose(h, np.round(h, 1)), mode)

    def test_uniform_covers_the_whole_range(self):
        h = sample_hazard(np.random.default_rng(2), "uniform", 50000)
        self.assertLessEqual(h.min(), 1.1)
        self.assertGreaterEqual(h.max(), 9.9)
        self.assertAlmostEqual(h.mean(), 5.5, delta=0.1)

    def test_constant_is_one(self):
        self.assertTrue((sample_hazard(np.random.default_rng(3), "constant", 100) == 1.0).all())

    def test_hazard_max_is_respected_and_one_means_no_hazard(self):
        for hm in (1.0, 2.0, 5.0):
            h = sample_hazard(np.random.default_rng(4), "uniform", 5000, hm)
            self.assertLessEqual(h.max(), hm)
            self.assertGreaterEqual(h.min(), 1.0)
        self.assertTrue((sample_hazard(np.random.default_rng(4), "uniform", 100, 1.0) == 1.0).all())

    def test_bad_inputs_raise(self):
        with self.assertRaises(ValueError):
            sample_hazard(np.random.default_rng(0), "uniform", 5, 0.5)
        with self.assertRaises(ValueError):
            sample_hazard(np.random.default_rng(0), "nope", 5)


class TestUniverseHazard(unittest.TestCase):
    def test_link_costs_are_distance_times_hazard_in_range(self):
        U = generate_universe(200, 7)
        ratios = [c / U.euclid(i, j) for i, nb in enumerate(U.adj) for j, c in nb]
        self.assertGreaterEqual(min(ratios), 1.0 - 1e-9)
        self.assertLessEqual(max(ratios), 10.0 + 1e-9)
        self.assertGreater(max(ratios), 8.0)      # default range is really 1..10, not 1..3

    def test_changing_hazard_keeps_geometry_obstacles_and_links(self):
        A = generate_universe(300, 5, hazard="constant")
        B = generate_universe(300, 5, hazard="uniform", hazard_max=10.0)
        C = generate_universe(300, 5, hazard="heavy", hazard_max=3.0)
        for X in (B, C):
            self.assertTrue(np.array_equal(A.coords, X.coords))
            self.assertTrue(np.array_equal(A.blocked, X.blocked))
            self.assertEqual([[j for j, _ in nb] for nb in A.adj], [[j for j, _ in nb] for nb in X.adj])

    def test_deterministic(self):
        a, b = generate_universe(150, 9), generate_universe(150, 9)
        self.assertEqual(a.adj, b.adj)


if __name__ == "__main__":
    unittest.main()
