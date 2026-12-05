from functools import lru_cache

from universe import generate_universe


def universe_key(d: dict) -> tuple:
    return (int(d["n"]), int(d["seed"]), int(d["k_min"]), int(d["k_max"]),
            str(d["hazard"]), float(d["obstacle_frac"]), float(d.get("hazard_max", 10.0)))


@lru_cache(maxsize=16)
def get_universe(n, seed, k_min, k_max, hazard, obstacle_frac, hazard_max=10.0):
    return generate_universe(n, seed, k_min, k_max, hazard, obstacle_frac, hazard_max=hazard_max)


def build(d: dict):
    return get_universe(*universe_key(d))


def serialize(U) -> dict:
    edges = []
    for i, nb in enumerate(U.adj):
        for j, c in nb:
            if i < j:
                edges.append([i, j, c, c / U.euclid(i, j)])
    return dict(n=U.n, edge_count=U.edge_count, size=U.params.get("size", 1000.0),
                coords=U.coords.tolist(), edges=edges,
                blocked=[int(i) for i in U.blocked.nonzero()[0]])
