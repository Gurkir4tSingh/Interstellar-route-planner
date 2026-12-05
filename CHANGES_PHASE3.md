# Phase 3 changes (drop these files into the repo, same folders)

1. Hazard multiplier is now a DECIMAL FROM 1 TO 10 (one decimal place), as the TA asked.
   - universe.py: sample_hazard(); new argument hazard_max (default 10). Modes: constant (1.0), uniform (1..10), exponential, heavy (capped at hazard_max).
   - Hazard has its own random stream, so changing hazard changes ONLY the link costs; bodies, links and obstacles of a seed stay identical.
   - Every Phase 2 number is therefore different. All results were re-generated.
2. New experiments (experiments.py): hazard_range (max = 1,2,3,5,10), size_x_hazard, density_x_obstacles, heuristic_hazard, heuristic_weight (h = w x d, w = 1,2,3,5).
3. analyze.py: t-based 95% confidence intervals, p95 and share of Greedy routes >= 1.5x, results/failure_cases.json.
4. runtime_analysis.py (+ results/runtime_*): run time analysis, regenerated for the new hazard.
5. charts.py: chart_hazard_range.png, chart_heuristic_weight.png, chart_combined.png added.
6. Web: hazard_max slider, new hazard shading buckets, new result sections, presets regenerated (seeds, expect blocks, tests).

Run (repo root):
  python experiments.py        # about 1 minute
  python analyze.py
  python charts.py
  python showcase.py
  python runtime_analysis.py   # about 1-2 minutes; do not use the computer meanwhile (timing)
  python -m unittest discover -s tests
  python -m pytest web/server/tests
