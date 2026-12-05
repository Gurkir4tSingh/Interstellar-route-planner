# Interstellar Route Planner

SOFE 3720 Introduction to Artificial Intelligence, Ontario Tech University. Group project, Option 1.
Team: Gurkirat Singh, Ishaan Chaudari, Nicholas Schinkel, Ryan Sakrani.

A ship must fly from a start body to a goal body through a random 3D universe. We built four search
algorithms **from scratch** (no search libraries) and compared them on thousands of random universes:

| algorithm | priority | optimal? |
|---|---|---|
| UCS (uniform-cost) | g | yes |
| Greedy best-first | h | no |
| A* | g + h | yes, when h never overestimates |
| BFS | fewest links | no (ignores cost) |

## Problem formulation

- **State**: the celestial body the ship is at. **Action**: fly one link to a neighbouring body.
- **Cost of a link**: `distance x hazard`. Hazard is a **decimal from 1.0 to 10.0** (1 decimal place).
  Modes: `constant` (1.0), `uniform` (1 to max), `exponential` (1 + Exp(mean 2)), `heavy` (1 + Pareto(1.5)); all capped at `hazard_max`.
- **Goal test**: the ship is at the goal body.
- **Universe**: bodies uniform at random in a 1000 x 1000 x 1000 cube; each body links to 2 to 6 of its nearest neighbours; about 10% of bodies are obstacles (removed with all their links), so some goals are unreachable. Everything is generated from a seed, so every run is reproducible. Hazard has its own random stream: changing hazard changes only link costs, never the bodies, links or obstacles of a seed.
- **Heuristic**: straight-line 3D distance to the goal. Admissible (hazard >= 1) and consistent (triangle inequality).
- **Search type**: graph search with a closed set; priority queue is `heapq` with lazy deletion.

## Quick start (command line)

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install numpy pandas networkx matplotlib       # core + analysis
python3 main.py --n 300 --seed 260 --algo all --start 198 --goal 220 --quiet
```

Expected output (seed 260 is the "greedy trap" example):

```
algorithm found          cost  vs best  hops  expanded  generated  time ms
UCS       yes         2,927.9    1.00x     9       105        198     0.24
Greedy    yes         9,473.4    3.24x    10        11         33     0.06
A*        yes         2,927.9    1.00x     9        56        122     0.15
BFS       yes         5,985.8    2.04x     8       171        214     0.10
```

(`time ms` varies by machine.) Other options: `python3 main.py --help`
(`--n`, `--seed`, `--hazard {constant,uniform,exponential,heavy}`, `--obstacles`, `--k-min`, `--k-max`, `--plot file.png`).

## Web demo and presentation

A browser demo (FastAPI backend + Vite/TypeScript frontend) that races all four algorithms side by side.
The browser only draws what the Python backend returns. Full guide: [`docs/DEMO_GUIDE.md`](docs/DEMO_GUIDE.md) and [`web/README.md`](web/README.md).

```bash
cd web
python3 -m venv .venv && .venv/bin/python -m pip install -r requirements.txt
npm install                       # Node 20.19+ or 22.12+
npm run serve                     # http://localhost:8000/demo/   (Ctrl+C to stop)
```

## Reproduce the experiments

```bash
python experiments.py         # 11 experiments, 62 conditions x 30 seeds = 1,860 maps, 7,500 runs (about 1 minute)
python analyze.py             # means, t-based 95% confidence intervals, failure cases -> results/summary.json
python charts.py              # results/chart_*.png
python showcase.py            # the seed-260 greedy-trap figure
python runtime_analysis.py    # run-time analysis (1-2 minutes; do not use the computer meanwhile)
```

Every algorithm in an experiment runs on the identical map, start and goal (paired design).
Metrics: nodes expanded (also as % of UCS, mean of per-map ratios), cost ratio vs the UCS optimum,
solvable rate, run time (fastest of 7 repeats). Intervals use Student's t because there are only 30 seeds per condition.

## Headline results (hazard 1 to 10, 1000 bodies, 30 maps; details in `results/summary.json`)

- A* is optimal on all 1,704 solvable runs. It expands **19%** of UCS's nodes with no hazard and **73%** with hazard 1 to 10: the straight-line heuristic gets weaker as hazard grows (optimal cost is about 1.6x the straight line with no hazard, about 7.3x with hazard 1 to 10).
- Greedy expands about 5% of UCS's nodes but its route costs 1.44x the optimum on average (up to 4.28x on one map).
- BFS ignores cost: 1.32x the optimum on average.
- Inflating the heuristic (h = w x distance) trades optimality for fewer nodes; the safe amount depends on the true cost-to-distance ratio.

## Tests

```bash
python -m pytest -q            # 76 tests: course tests, hazard model, trace, runtime analysis, web API and content
```

`UCS` and `A*` costs are also cross-checked against `networkx` Dijkstra on all 1,860 instances.

## Repository layout

```
universe.py            seeded universe generator and hazard model
search.py              UCS, Greedy, A*, BFS (+ weighted A*), written from scratch
experiments.py         batch runner -> results/raw_results.csv
analyze.py             summaries, confidence intervals, failure cases
charts.py              result charts          showcase.py   greedy-trap example
runtime_analysis.py    run-time analysis      visualize.py  2D map plots
main.py                command-line front end
tests/                 unit tests
results/               generated data and charts
web/                   FastAPI backend + TypeScript frontend (demo and scroll presentation)
docs/                  demo guide and presentation script
CHANGES_PHASE3.md      what changed for the final phase
```

## Limitations

Synthetic random universes with one start and goal per seed; Python timings are noisy; the straight-line
heuristic ignores hazard (a hazard-aware admissible heuristic is untested future work); very sparse maps (k = 2) are mostly unsolvable, so we draw no conclusion there.
