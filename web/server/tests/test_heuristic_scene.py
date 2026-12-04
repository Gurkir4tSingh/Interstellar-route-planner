"""The heuristic section shows h(n) next to h*(n) and a consistency check on a real link. Those numbers
must be right: h <= h* (admissible) and h(n) <= cost(n, n') + h(n') (consistent), for exactly the node
and link the scene displays. h* is cross-checked against an independent shortest-path oracle."""
import math
import os
import re
import sys

import networkx as nx

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "web"))

from fastapi.testclient import TestClient  # noqa: E402

from server.app import app  # noqa: E402

client = TestClient(app)
SRC = open(os.path.join(ROOT, "web", "src", "sections", "heuristic.ts"), encoding="utf-8").read()
REGISTRY = open(os.path.join(ROOT, "web", "src", "sections", "registry.ts"), encoding="utf-8").read()
MD = open(os.path.join(ROOT, "web", "content", "presentation.md"), encoding="utf-8").read()


def scene_numbers():
    import json
    presets = {p["id"]: p for p in json.load(open(os.path.join(ROOT, "web", "content", "presets.json"), encoding="utf-8"))}
    pid = re.search(r"kind:\s*'heuristic',\s*preset:\s*'([^']+)'", REGISTRY).group(1)
    p = presets[pid]
    uni = p["universe"]
    run = client.post("/api/run", json=dict(universe=uni, start=p.get("start"), goal=p.get("goal"),
                                            algorithms=["ucs"], trace=False)).json()
    path, goal = run["results"]["ucs"]["path"], run["goal"]
    n0, n1 = path[1], (path[2] if len(path) > 2 else path[1])              # same choice as sections/heuristic.ts
    U = client.post("/api/universe", json=uni).json()
    xyz = U["coords"]
    d = lambda a, b: math.dist(xyz[a], xyz[b])
    edge = {(a, b): c for a, b, c, _ in U["edges"]}
    c = edge.get((min(n0, n1), max(n0, n1)), 0.0)
    rest = client.post("/api/run", json=dict(universe=uni, start=n0, goal=goal, algorithms=["ucs"], trace=False)).json()
    G = nx.Graph()
    for a, b, w, _ in U["edges"]:
        G.add_edge(a, b, weight=w)
    return dict(h=d(n0, goal), h1=d(n1, goal), c=c, hstar=rest["results"]["ucs"]["cost"],
                oracle=nx.dijkstra_path_length(G, n0, goal), n0=n0, n1=n1, goal=goal)


def test_displayed_h_is_at_most_hstar():
    s = scene_numbers()
    print(f"\n  displayed: h = {s['h']:.1f}   h* = {s['hstar']:.1f}")
    assert s["h"] <= s["hstar"] + 1e-9, "the heuristic overestimates: labels swapped or data wrong"
    assert s["hstar"] > 0 and s["h"] > 0


def test_hstar_matches_independent_dijkstra():
    s = scene_numbers()
    assert math.isclose(s["hstar"], s["oracle"], rel_tol=1e-9)


def test_displayed_link_is_consistent():
    s = scene_numbers()
    print(f"\n  displayed: h(n) = {s['h']:.1f} <= cost {s['c']:.1f} + h(n') {s['h1']:.1f} = {s['c'] + s['h1']:.1f}")
    assert s["c"] > 0, "the displayed link must be a real edge"
    assert s["h"] <= s["c"] + s["h1"] + 1e-9


def test_labels_are_wired_to_the_right_numbers():
    """guards against swapping the two labels in the scene source or in the caption order"""
    assert "`h = ${h.toFixed(1)}`" in SRC and "`h* = ${hstar.toFixed(1)}`" in SRC
    assert "h: h.toFixed(1), hstar: hstar.toFixed(1)" in SRC
    assert "{{scene.h}} ≤ {{scene.hstar}}" in MD            # caption reads "h <= h*"
    assert "throw new Error" in SRC and "h > hstar" in SRC       # the scene refuses to render a violated heuristic
