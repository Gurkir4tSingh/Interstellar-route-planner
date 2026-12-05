"""Aggregate raw_results.csv into per-condition summaries (printed + results/summary.json)."""
import json
import sys

import numpy as np
import pandas as pd

from runtime_analysis import mean_ci     # t-based 95% confidence interval (small samples: 30 seeds)

ORDER = {"size": ["50", "100", "250", "500", "1000", "2500", "5000"],
         "density": ["k=2", "k=3", "k=4", "k=6"],
         "hazard": ["constant", "uniform", "exponential", "heavy"],
         "obstacles": ["0%", "10%", "20%", "30%", "40%"],
         "distance": ["near", "mid", "far"],
         "heuristic": ["n=1000", "n=5000"],
         "hazard_range": ["max=1", "max=2", "max=3", "max=5", "max=10"],
         "size_x_hazard": [f"n={n}|{h}" for n in (100, 500, 1000, 2500) for h in ("constant", "uniform", "heavy")],
         "density_x_obstacles": [f"k={k}|{o}%" for k in (2, 3, 4, 6) for o in (0, 10, 20, 30)],
         "heuristic_hazard": ["max=10", "max=2"],
         "heuristic_weight": ["max=10", "max=3"]}


def summarize(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    ucs = df[df.algo == "ucs"].set_index(["experiment", "condition", "seed"])
    df = df.join(ucs[["expanded", "time_ms"]].rename(columns={"expanded": "ucs_expanded",
                                                              "time_ms": "ucs_time"}),
                 on=["experiment", "condition", "seed"])
    df["cost_ratio"] = df.cost / df.optimal_cost
    df["opt_hit"] = np.isclose(df.cost, df.optimal_cost, rtol=1e-9)
    df["exp_vs_ucs"] = df.expanded / df.ucs_expanded
    rows = []
    for (exp, cond, algo), g in df.groupby(["experiment", "condition", "algo"], sort=False):
        solv = g[g.solvable == 1]
        rows.append(dict(
            experiment=exp, condition=cond, algo=algo, instances=len(g),
            success_rate=g.found.mean(), solvable_rate=g.solvable.mean(),
            mean_cost_ratio=solv.cost_ratio.mean(), max_cost_ratio=solv.cost_ratio.max(),
            cost_ratio_ci_lo=mean_ci(solv.cost_ratio)[1] if len(solv) else np.nan,
            cost_ratio_ci_hi=mean_ci(solv.cost_ratio)[2] if len(solv) else np.nan,
            p95_cost_ratio=solv.cost_ratio.quantile(0.95), share_ge_1_5=(solv.cost_ratio >= 1.5).mean(),
            n_solvable=len(solv),
            optimal_frac=solv.opt_hit.mean(),
            mean_expanded=solv.expanded.mean(), median_expanded=solv.expanded.median(),
            mean_expanded_pct_of_ucs=100 * solv.exp_vs_ucs.mean(),
            exp_pct_ci_lo=max(0.0, 100 * mean_ci(solv.exp_vs_ucs)[1]) if len(solv) else np.nan,
            exp_pct_ci_hi=100 * mean_ci(solv.exp_vs_ucs)[2] if len(solv) else np.nan,
            mean_generated=solv.generated.mean(), mean_max_frontier=solv.max_frontier.mean(),
            mean_time_ms=solv.time_ms.mean(), mean_hops=solv.hops.mean(),
            mean_straight=solv.straight_dist.mean()))
    return pd.DataFrame(rows)


def failure_cases(df: pd.DataFrame, top=5) -> dict:
    """Where do the algorithms fail? (a) unreachable goals, (b) non-optimal answers, worst first."""
    ucs = df[df.algo == "ucs"].set_index(["experiment", "condition", "seed"])
    d = df.join(ucs[["expanded"]].rename(columns={"expanded": "ucs_expanded"}),
                on=["experiment", "condition", "seed"])
    d["cost_ratio"] = d.cost / d.optimal_cost
    out = {}
    base = d[d.algo == "ucs"]
    out["unsolvable"] = {f"{e}/{c}": int((g.solvable == 0).sum())
                         for (e, c), g in base.groupby(["experiment", "condition"], sort=False)
                         if (g.solvable == 0).any()}
    out["instances_total"] = int(len(base))
    out["instances_unsolvable"] = int((base.solvable == 0).sum())
    for algo in ("greedy", "bfs", "astar", "astar_w2", "astar_h0"):
        g = d[(d.algo == algo) & (d.solvable == 1)]
        if g.empty:
            continue
        bad = g[g.cost_ratio > 1 + 1e-9].sort_values("cost_ratio", ascending=False)
        out[algo] = dict(runs=int(len(g)), non_optimal=int(len(bad)),
                         non_optimal_pct=round(100 * len(bad) / len(g), 2),
                         worst=[dict(experiment=r.experiment, condition=r.condition, seed=int(r.seed),
                                     cost_ratio=round(float(r.cost_ratio), 3), expanded=int(r.expanded),
                                     ucs_expanded=int(r.ucs_expanded))
                                for r in bad.head(top).itertuples()])
    return out


def main(path="results/raw_results.csv", out="results/summary.json"):
    df = pd.read_csv(path)
    with open(out.replace("summary.json", "failure_cases.json"), "w") as f:
        json.dump(failure_cases(df), f, indent=1)
    S = summarize(df)
    S.to_json(out, orient="records", indent=1)
    S.to_csv(out.replace(".json", ".csv"), index=False)
    pd.set_option("display.width", 250, "display.max_columns", 30, "display.float_format", "{:.2f}".format)
    for exp, conds in ORDER.items():
        print(f"\n=== {exp} ===")
        sub = S[S.experiment == exp]
        for c in conds:
            print(f"-- {c}")
            print(sub[sub.condition == c][["algo", "solvable_rate", "success_rate", "mean_cost_ratio",
                                           "max_cost_ratio", "optimal_frac", "mean_expanded",
                                           "mean_expanded_pct_of_ucs", "mean_time_ms"]]
                  .to_string(index=False))


if __name__ == "__main__":
    main(*sys.argv[1:])
