import math

from search import ALGO_LABEL, run_algo
from universe import pick_start_goal


class BadRequest(ValueError):
    pass


def _num(x):
    return None if isinstance(x, float) and math.isinf(x) else x


def serialize_result(r, with_trace: bool) -> dict:
    return dict(label=ALGO_LABEL.get(r.algo, r.algo), found=r.found, cost=_num(r.cost), hops=r.hops,
                expanded=r.expanded, generated=r.generated, max_frontier=r.max_frontier,
                time_ms=r.time_ms, path=[int(v) for v in r.path],
                trace=[[int(n), g, f, [int(k) for k in kids]] for n, g, f, kids in r.trace]
                if with_trace else [])


def run(U, algorithms, start=None, goal=None, distance="far", trace=True) -> dict:
    unknown = [a for a in algorithms if a not in ALGO_LABEL]
    if unknown:
        raise BadRequest(f"unknown algorithm(s): {', '.join(unknown)}")
    ps, pg = pick_start_goal(U, U.seed, distance)
    s = ps if start is None else start
    g = pg if goal is None else goal
    for name, v in (("start", s), ("goal", g)):
        if not 0 <= v < U.n:
            raise BadRequest(f"{name} body {v} is out of range 0..{U.n - 1}")
        if U.blocked[v]:
            raise BadRequest(f"{name} body {v} is an obstacle")
    ref = run_algo("ucs", U, s, g)
    results = {}
    for a in dict.fromkeys(algorithms):
        r = ref if (a == "ucs" and not trace) else run_algo(a, U, s, g, record_trace=trace)
        results[a] = serialize_result(r, trace)
    return dict(start=int(s), goal=int(g), straight_dist=U.euclid(s, g),
                reference=dict(algo="ucs", found=ref.found, cost=_num(ref.cost), expanded=ref.expanded),
                results=results)
