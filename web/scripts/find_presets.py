"""Reproducible scans that pick the demo presets which are not fixed by the progress report.

Run from the repo root:  web/.venv/Scripts/python web/scripts/find_presets.py
Prints the chosen seeds; paste them into web/content/presets.json (test_api.py re-checks them).
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

from search import run_algo  # noqa: E402
from universe import generate_universe, pick_start_goal  # noqa: E402


def heavy(n=300, scan=500):
    """Heavy-tailed hazard, WORST CASE (preset "heavy-hazard-worst"): largest Greedy cost ratio
    over seeds 0..scan-1 (n=300, far) where A* still saves >= 40% of UCS expansions."""
    best = None
    for seed in range(scan):
        U = generate_universe(n, seed, hazard="heavy")
        s, g = pick_start_goal(U, seed, "far")
        u, a, gr = (run_algo(x, U, s, g) for x in ("ucs", "astar", "greedy"))
        if not u.found or a.expanded > 0.6 * u.expanded:
            continue
        ratio = gr.cost / u.cost
        if best is None or ratio > best[0]:
            best = (ratio, seed, s, g, u.expanded, a.expanded, gr.expanded)
    return best


TYPICAL_TARGET = 4.0     # centre of the 3-5x band


def heavy_typical(n=300, scan=500):
    """Heavy-tailed hazard, representative (preset "heavy-hazard").

    Rule: among seeds 0..scan-1 (n=300, hazard=heavy, distance=far) where the goal is reachable,
    Greedy's cost ratio is in [3, 5] and A* expands < 60% of UCS's nodes, take the seed whose
    ratio is closest to TYPICAL_TARGET (4.0). Ties: lowest seed.
    """
    best = None
    for seed in range(scan):
        U = generate_universe(n, seed, hazard="heavy")
        s, g = pick_start_goal(U, seed, "far")
        u, a, gr = (run_algo(x, U, s, g) for x in ("ucs", "astar", "greedy"))
        if not u.found or a.expanded >= 0.6 * u.expanded:
            continue
        ratio = gr.cost / u.cost
        if 3.0 <= ratio <= 5.0 and (best is None or abs(ratio - TYPICAL_TARGET) < best[0]):
            best = (abs(ratio - TYPICAL_TARGET), ratio, seed, s, g, u.expanded, a.expanded, gr.expanded)
    return best[1:] if best else None


def unreachable(n=200, scan=300):
    """First seed (n=200, k=2..3, 20% obstacles) where the goal is cut off but the start still
    has a non-trivial reachable region, so the search visibly floods it before reporting failure."""
    for seed in range(scan):
        U = generate_universe(n, seed, k_min=2, k_max=3, obstacle_frac=0.2)
        s, g = pick_start_goal(U, seed, "far")
        u = run_algo("ucs", U, s, g)
        if not u.found and 25 <= u.expanded <= 90:
            return seed, s, g, u.expanded
    return None


if __name__ == "__main__":
    print("heavy-worst (ratio, seed, start, goal, ucs_exp, astar_exp, greedy_exp):", heavy())
    print("heavy-typical (ratio, seed, start, goal, ucs_exp, astar_exp, greedy_exp):", heavy_typical())
    print("unreachable (seed, start, goal, ucs_expanded):", unreachable())
