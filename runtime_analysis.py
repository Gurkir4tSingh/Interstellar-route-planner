"""Run time analysis: how long each algorithm takes, and why.

The progress report used nodes expanded as the main effort measure because wall-clock times in Python
are a few milliseconds. This script measures time properly and ties it back to expansions:

  1. Protocol   every (map size, seed) instance is timed REPEATS times per algorithm with the garbage
                collector off; the fastest repeat is the instance's time (standard micro-benchmark practice,
                it is the run least disturbed by the operating system). The spread between repeats is
                reported so the reader can see how noisy the measurement is.
  2. Scaling    mean time per algorithm against the number of bodies, plus a log-log slope (the empirical
                growth exponent).
  3. Cost per expansion   total time / total expansions, in microseconds. Shows what one expansion costs
                for each algorithm (a heap push + the heuristic lookup is not free).
  4. A* overhead   how much of A*'s time is the one-off heuristic table (numpy distances to the goal) and
                whether A*'s saving in expansions turns into the same saving in time.

Usage (from the repo root):   python runtime_analysis.py
Output: results/runtime_raw.csv, results/runtime_summary.json, results/chart_runtime.png
"""
from __future__ import annotations

import csv
import gc
import json
import math
import os
import sys
import time

import numpy as np

from search import heuristic_table, run_algo
from universe import generate_universe, pick_start_goal

SIZES = (50, 100, 250, 500, 1000, 2500, 5000)
SEEDS = list(range(30))
ALGOS = ("ucs", "greedy", "astar", "bfs")
REPEATS = 7
BASE = dict(k_min=2, k_max=6, hazard="uniform", obstacle_frac=0.10)


def t_crit(df: int) -> float:
    """Two-sided 95% Student-t critical value (Cornish-Fisher expansion; exact to 3 decimals for df >= 5)."""
    z = 1.959964
    if df < 1:
        return float("nan")
    return (z + (z ** 3 + z) / (4 * df)
            + (5 * z ** 5 + 16 * z ** 3 + 3 * z) / (96 * df ** 2)
            + (3 * z ** 7 + 19 * z ** 5 + 17 * z ** 3 - z) / (384 * df ** 3))


def mean_ci(values) -> tuple[float, float, float]:
    x = np.asarray(values, dtype=float)
    m = float(x.mean())
    if len(x) < 2:
        return m, m, m
    h = t_crit(len(x) - 1) * float(x.std(ddof=1)) / math.sqrt(len(x))
    return m, m - h, m + h


def time_algo(algo, U, s, g):
    """(result, [time_ms per repeat]); one untimed warm-up, garbage collector off while timing."""
    run_algo(algo, U, s, g)
    times = []
    res = None
    gc.collect()
    gc.disable()
    try:
        for _ in range(REPEATS):
            res = run_algo(algo, U, s, g)
            times.append(res.time_ms)
    finally:
        gc.enable()
    return res, times


def time_heuristic_table(U, g) -> float:
    heuristic_table(U, g)
    best = float("inf")
    gc.disable()
    try:
        for _ in range(REPEATS):
            t0 = time.perf_counter()
            heuristic_table(U, g)
            best = min(best, (time.perf_counter() - t0) * 1000.0)
    finally:
        gc.enable()
    return best


def collect(out_dir="results"):
    os.makedirs(out_dir, exist_ok=True)
    fields = ["n", "seed", "algo", "found", "expanded", "cost", "time_min_ms", "time_median_ms",
              "time_cv_pct", "heuristic_setup_ms"]
    rows = []
    t_start = time.time()
    for n in SIZES:
        for seed in SEEDS:
            U = generate_universe(n, seed, **BASE)
            s, g = pick_start_goal(U, seed, "any")
            h_ms = time_heuristic_table(U, g)
            for algo in ALGOS:
                res, ts = time_algo(algo, U, s, g)
                ts = np.asarray(ts)
                rows.append(dict(
                    n=n, seed=seed, algo=algo, found=int(res.found), expanded=res.expanded,
                    cost=res.cost if res.found else "", time_min_ms=round(float(ts.min()), 5),
                    time_median_ms=round(float(np.median(ts)), 5),
                    time_cv_pct=round(100 * float(ts.std(ddof=1) / ts.mean()), 3),
                    heuristic_setup_ms=round(h_ms, 5) if algo in ("greedy", "astar") else 0.0))
        print(f"  n={n:<5} done ({time.time() - t_start:5.1f}s)", flush=True)
    with open(os.path.join(out_dir, "runtime_raw.csv"), "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        w.writerows(rows)
    return rows


def summarize(rows):
    import pandas as pd
    df = pd.DataFrame(rows)
    df = df[df.found == 1].copy()                    # solvable instances only (same rule as analyze.py)
    ucs = df[df.algo == "ucs"].set_index(["n", "seed"])
    df = df.join(ucs[["expanded", "time_min_ms"]].rename(
        columns={"expanded": "ucs_expanded", "time_min_ms": "ucs_time"}), on=["n", "seed"])
    df["time_pct_of_ucs"] = 100 * df.time_min_ms / df.ucs_time
    df["exp_pct_of_ucs"] = 100 * df.expanded / df.ucs_expanded

    out_rows = []
    for (n, algo), g in df.groupby(["n", "algo"], sort=False):
        t = mean_ci(g.time_min_ms)
        tp = mean_ci(g.time_pct_of_ucs)
        ep = mean_ci(g.exp_pct_of_ucs)
        out_rows.append(dict(
            n=int(n), algo=algo, instances=len(g),
            mean_time_ms=t[0], time_ci_lo=t[1], time_ci_hi=t[2],
            mean_expanded=float(g.expanded.mean()),
            us_per_expansion=1000.0 * float(g.time_min_ms.sum() / g.expanded.sum()),
            time_pct_of_ucs=tp[0], time_pct_ci_lo=tp[1], time_pct_ci_hi=tp[2],
            # ratio of totals: all of this algorithm's time over all of UCS's time on the same instances.
            # It differs from the mean of per-instance ratios above when a fixed set-up cost (Greedy's
            # heuristic table) weighs more on easy instances than on hard ones.
            time_pct_of_ucs_total=100 * float(g.time_min_ms.sum() / g.ucs_time.sum()),
            exp_pct_of_ucs=ep[0], exp_pct_ci_lo=ep[1], exp_pct_ci_hi=ep[2],
            mean_heuristic_setup_ms=float(g.heuristic_setup_ms.mean()),
            heuristic_setup_pct_of_time=(100 * float(g.heuristic_setup_ms.sum() / g.time_min_ms.sum())
                                         if algo in ("greedy", "astar") else 0.0)))

    # growth exponent: slope of log(mean time) against log(n), with its R^2
    scaling = {}
    for algo in ALGOS:
        pts = sorted((r["n"], r["mean_time_ms"]) for r in out_rows if r["algo"] == algo)
        x = np.log([p[0] for p in pts])
        y = np.log([p[1] for p in pts])
        slope, intercept = np.polyfit(x, y, 1)
        pred = slope * x + intercept
        ss_tot = float(((y - y.mean()) ** 2).sum())
        r2 = 1.0 if ss_tot == 0 else 1 - float(((y - pred) ** 2).sum()) / ss_tot
        scaling[algo] = dict(exponent=float(slope), r2=r2)

    allrows = pd.DataFrame(rows)
    noise = dict(median_cv_pct=float(allrows.time_cv_pct.median()),
                 p90_cv_pct=float(allrows.time_cv_pct.quantile(0.9)),
                 median_min_vs_median_pct=float((100 * (allrows.time_median_ms / allrows.time_min_ms - 1)).median()))
    return dict(
        protocol=dict(sizes=list(SIZES), seeds=len(SEEDS), repeats=REPEATS, statistic="fastest of repeats",
                      gc="disabled while timing", ci="95% Student-t interval over seeds", base=BASE,
                      solvable_instances_only=True),
        rows=out_rows, scaling=scaling, noise=noise)


def draw_chart(summary, path="results/chart_runtime.png"):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.ticker import FuncFormatter

    SURF, GRID, AXIS, INK, INK2 = "#0b1020", "#1c2442", "#2e3858", "#e6e9f2", "#aab3cc"
    COL = {"astar": "#3987e5", "greedy": "#d95926", "ucs": "#199e70", "bfs": "#c98500"}
    NAME = {"astar": "A*", "greedy": "Greedy", "ucs": "UCS", "bfs": "BFS"}
    plt.rcParams.update({"font.size": 15, "axes.labelcolor": INK2, "xtick.color": INK2, "ytick.color": INK2,
                         "text.color": INK, "axes.edgecolor": AXIS, "figure.facecolor": SURF,
                         "axes.facecolor": SURF, "savefig.facecolor": SURF})
    R = summary["rows"]
    sizes = list(SIZES)

    def series(algo, key):
        d = {r["n"]: r[key] for r in R if r["algo"] == algo}
        return [d[n] for n in sizes]

    def clean(ax):
        for sp in ("top", "right"):
            ax.spines[sp].set_visible(False)
        ax.grid(axis="y", color=GRID, lw=1)
        ax.set_axisbelow(True)
        ax.tick_params(length=0, pad=8)

    fig, (a1, a2) = plt.subplots(1, 2, figsize=(14, 5.8), dpi=100, gridspec_kw={"wspace": 0.28})
    for algo in ("ucs", "bfs", "astar", "greedy"):
        y = series(algo, "mean_time_ms")
        a1.plot(sizes, y, color=COL[algo], lw=2, label=NAME[algo], zorder=3)
        a1.scatter(sizes, y, s=50, color=COL[algo], edgecolors=SURF, linewidths=1.5, zorder=4)
    a1.set_xscale("log")
    a1.set_yscale("log")
    a1.set_xticks(sizes)
    a1.xaxis.set_major_formatter(FuncFormatter(lambda v, _: f"{int(v):,}"))
    a1.xaxis.set_minor_formatter(FuncFormatter(lambda v, _: ""))
    a1.yaxis.set_major_formatter(FuncFormatter(lambda v, _: f"{v:g}"))
    a1.set_xlabel("Celestial bodies in the map", labelpad=10)
    a1.set_ylabel("Run time per search (ms, mean of 30 seeds)", labelpad=10)
    a1.set_title("Run time grows with map size", color=INK2, fontsize=15, loc="left", pad=10)
    a1.legend(loc="upper left", frameon=False, ncol=2, labelcolor=INK2, handlelength=1.4)
    clean(a1)
    a1.tick_params(axis="x", labelsize=12)

    exp = series("astar", "exp_pct_of_ucs")
    tim = series("astar", "time_pct_of_ucs")
    x = np.arange(len(sizes))
    w = 0.36
    a2.bar(x - w / 2, exp, width=w, color="#8b95b3", label="Nodes expanded", zorder=3)
    a2.bar(x + w / 2, tim, width=w, color=COL["astar"], label="Run time", zorder=3)
    for xi, v in zip(x - w / 2, exp):
        a2.text(xi, v + 1.5, f"{v:.0f}", ha="center", color=INK, fontsize=11)
    for xi, v in zip(x + w / 2, tim):
        a2.text(xi, v + 1.5, f"{v:.0f}", ha="center", color=INK, fontsize=11)
    a2.axhline(100, color=AXIS, lw=1.5, zorder=2)
    a2.set_xticks(x)
    a2.set_xticklabels([f"{n:,}" for n in sizes], fontsize=12)
    a2.set_ylim(0, 112)
    a2.yaxis.set_major_formatter(FuncFormatter(lambda v, _: f"{int(v)}%"))
    a2.set_xlabel("Celestial bodies in the map", labelpad=10)
    a2.set_ylabel("A* as % of UCS", labelpad=10)
    a2.set_title("A* saves less time than nodes", color=INK2, fontsize=15, loc="left", pad=10)
    a2.legend(loc="upper right", frameon=False, ncol=2, labelcolor=INK2, handlelength=1.2, fontsize=12)
    clean(a2)
    fig.subplots_adjust(left=0.07, right=0.985, top=0.9, bottom=0.14)
    fig.savefig(path)
    plt.close(fig)


def main(out_dir="results"):
    print(f"timing {len(SIZES)} sizes x {len(SEEDS)} seeds x {len(ALGOS)} algorithms x {REPEATS} repeats")
    rows = collect(out_dir)
    summary = summarize(rows)
    with open(os.path.join(out_dir, "runtime_summary.json"), "w") as f:
        json.dump(summary, f, indent=1)
    draw_chart(summary, os.path.join(out_dir, "chart_runtime.png"))

    print("\nmean time (ms)  [95% CI]   |  us per expansion  |  time % of UCS vs expanded % of UCS")
    for n in SIZES:
        print(f"-- n={n}")
        for r in (r for r in summary["rows"] if r["n"] == n):
            print(f"   {r['algo']:<7} {r['mean_time_ms']:8.3f} [{r['time_ci_lo']:7.3f}, {r['time_ci_hi']:7.3f}]"
                  f"   {r['us_per_expansion']:6.2f}   time {r['time_pct_of_ucs']:6.1f}% (total {r['time_pct_of_ucs_total']:5.1f}%)   expanded {r['exp_pct_of_ucs']:6.1f}%"
                  f"   heuristic setup {r['heuristic_setup_pct_of_time']:4.1f}% of time")
    print("\nlog-log growth exponent (time ~ n^b):")
    for a, v in summary["scaling"].items():
        print(f"   {a:<7} b = {v['exponent']:.2f}  (R^2 = {v['r2']:.3f})")
    print("\nnoise:", {k: round(v, 2) for k, v in summary["noise"].items()})


if __name__ == "__main__":
    main(*sys.argv[1:])
