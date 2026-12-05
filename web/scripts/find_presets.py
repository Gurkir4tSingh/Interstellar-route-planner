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


TYPICAL_TARGET = 1.6     # centre of the 1.4-1.8x band (heavy-hazard mean Greedy ratio at n=1000 is about 1.6)


def heavy_typical(n=300, scan=500):
    """Heavy-tailed hazard, representative (preset "heavy-hazard").

    Rule: among seeds 0..scan-1 (n=300, hazard=heavy, distance=far) where the goal is reachable,
    Greedy's cost ratio is in [1.4, 1.8] and A* expands < 60% of UCS's nodes, take the seed whose
    ratio is closest to TYPICAL_TARGET (1.6). Ties: lowest seed.
    """
    best = None
    for seed in range(scan):
        U = generate_universe(n, seed, hazard="heavy")
        s, g = pick_start_goal(U, seed, "far")
        u, a, gr = (run_algo(x, U, s, g) for x in ("ucs", "astar", "greedy"))
        if not u.found or a.expanded >= 0.6 * u.expanded:
            continue
        ratio = gr.cost / u.cost
        if 1.4 <= ratio <= 1.8 and (best is None or abs(ratio - TYPICAL_TARGET) < best[0]):
            best = (abs(ratio - TYPICAL_TARGET), ratio, seed, s, g, u.expanded, a.expanded, gr.expanded)
    return best[1:] if best else None


TARGET_RATIO = 1.05


def inadmissible(n=300, scan=3000, min_ratio=1.03):
    """Inadmissible heuristic (preset "inadmissible-heuristic").

    Rule: among seeds 0..scan-1 (n=300, hazard=uniform, distance=far) where the goal is reachable:
      * A* (2x h) returns a HIGHER cost than UCS, ratio >= min_ratio (a visible gap),
      * A* (h=d) matches the UCS cost (admissible => optimal),
      * A* (2x h) expands fewer nodes than A* (h=d)  (the payoff for giving up optimality).
    Take the seed whose ratio is closest to TARGET_RATIO (1.05): a gap you can see in the table,
    but not the multi-thousand-seed extreme (summary.json: max 1.036 at n=1000, 1.040 at n=5000).
    Ties: lowest seed.
    """
    best = None
    for seed in range(scan):
        U = generate_universe(n, seed)
        s, g = pick_start_goal(U, seed, "far")
        u, a, w2 = (run_algo(x, U, s, g) for x in ("ucs", "astar", "astar_w2"))
        if not u.found or abs(a.cost - u.cost) > 1e-9 or w2.expanded >= a.expanded:
            continue
        ratio = w2.cost / u.cost
        if ratio >= min_ratio and (best is None or abs(ratio - TARGET_RATIO) < best[0]):
            best = (abs(ratio - TARGET_RATIO), ratio, seed, s, g, u.expanded, a.expanded, w2.expanded)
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
    print("inadmissible (ratio, seed, start, goal, ucs_exp, astar_exp, w2_exp):", inadmissible())
    print("unreachable (seed, start, goal, ucs_expanded):", unreachable())
