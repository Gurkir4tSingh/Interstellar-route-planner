"""API parity: /api/run must equal the project's own run_algo and main.py's printed table exactly."""
import json
import os
import re
import subprocess
import sys

import pytest

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "web"))

from fastapi.testclient import TestClient  # noqa: E402

from search import ALGO_LABEL, run_algo  # noqa: E402
from server.app import app  # noqa: E402
from universe import generate_universe  # noqa: E402

client = TestClient(app)
PRESETS = json.load(open(os.path.join(ROOT, "web", "content", "presets.json"), encoding="utf-8"))


def run_preset(p, trace=True):
    r = client.post("/api/run", json=dict(universe=p["universe"], start=p.get("start"),
                                          goal=p.get("goal"), algorithms=p["algorithms"], trace=trace))
    assert r.status_code == 200, r.text
    return r.json()


def test_meta_lists_every_algorithm_and_hazard():
    m = client.get("/api/meta").json()
    assert [a["id"] for a in m["algorithms"]] == list(ALGO_LABEL)
    assert m["hazard_modes"] == ["constant", "uniform", "exponential", "heavy"]
    assert m["params"]["n"]["min"] == 50 and m["params"]["n"]["max"] == 5000
    assert m["params"]["obstacle_frac"]["default"] == 0.10
    assert m["default_distance"] == "far"


@pytest.mark.parametrize("p", PRESETS, ids=[p["id"] for p in PRESETS])
def test_preset_matches_run_algo_exactly(p):
    out = run_preset(p)
    U = generate_universe(**p["universe"])
    for a in p["algorithms"]:
        ref = run_algo(a, U, p["start"], p["goal"])
        got = out["results"][a]
        assert got["found"] == ref.found
        assert got["expanded"] == ref.expanded and got["generated"] == ref.generated
        assert got["max_frontier"] == ref.max_frontier and got["hops"] == ref.hops
        assert got["path"] == ref.path
        assert got["cost"] == (ref.cost if ref.found else None)
        assert len(got["trace"]) == got["expanded"]


@pytest.mark.parametrize("p", PRESETS, ids=[p["id"] for p in PRESETS])
def test_preset_expectations(p):
    out = run_preset(p, trace=False)
    for a, exp in p["expect"].items():
        got = out["results"][a]
        assert got["found"] == exp["found"], a
        assert got["expanded"] == exp["expanded"], a
        if exp["found"]:
            assert round(got["cost"], 1) == exp["cost"], a


@pytest.mark.parametrize("pid", ["p100-11894", "greedy-trap-440"])
def test_matches_main_py_stdout(pid):
    p = next(x for x in PRESETS if x["id"] == pid)
    u = p["universe"]
    cmd = [sys.executable, "-B", os.path.join(ROOT, "main.py"), "--n", str(u["n"]), "--seed", str(u["seed"]),
           "--start", str(p["start"]), "--goal", str(p["goal"]), "--quiet"]
    stdout = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, check=True).stdout
    out = run_preset(p, trace=False)
    for a in ("ucs", "greedy", "astar", "bfs"):
        row = next(l for l in stdout.splitlines() if l.startswith(ALGO_LABEL[a].ljust(10)))
        nums = re.findall(r"[\d,]+\.?\d*", row)
        cost, hops, expanded, generated = nums[0], nums[2], nums[3], nums[4]
        r = out["results"][a]
        assert f"{r['cost']:,.1f}" == cost
        assert (r["hops"], r["expanded"], r["generated"]) == (int(hops), int(expanded), int(generated))


def test_showcase_json_matches_trap_preset():
    sc = client.get("/api/results/showcase.json").json()
    out = run_preset(next(x for x in PRESETS if x["id"] == "greedy-trap-440"), trace=False)
    assert (out["start"], out["goal"]) == (sc["start"], sc["goal"])
    for a, v in sc["res"].items():
        assert out["results"][a]["cost"] == v["cost"] and out["results"][a]["expanded"] == v["expanded"]


def test_default_start_goal_follow_main_py():
    out = client.post("/api/run", json=dict(universe=dict(n=100, seed=11894), algorithms=["ucs"])).json()
    assert (out["start"], out["goal"]) == (62, 87)


def test_reference_present_even_without_ucs():
    out = client.post("/api/run", json=dict(universe=dict(n=100, seed=11894), algorithms=["astar"])).json()
    assert "ucs" not in out["results"] and round(out["reference"]["cost"], 1) == 2442.1


def test_validation_errors():
    base = dict(universe=dict(n=100, seed=1), algorithms=["ucs"])
    assert client.post("/api/run", json=dict(base, start=10_000)).status_code == 422
    assert client.post("/api/run", json=dict(base, algorithms=["nope"])).status_code == 422
    assert client.post("/api/run", json=dict(base, distance="far-far")).status_code == 422
    assert client.post("/api/universe", json=dict(n=100, seed=1, hazard="bogus")).status_code == 422
    blocked = client.post("/api/universe", json=dict(n=100, seed=1)).json()["blocked"][0]
    assert client.post("/api/run", json=dict(base, start=blocked)).status_code == 422


def test_universe_payload():
    u = client.post("/api/universe", json=dict(n=100, seed=11894)).json()
    U = generate_universe(100, 11894)
    assert u["n"] == 100 and len(u["coords"]) == 100 and len(u["edges"]) == U.edge_count
    assert len(u["blocked"]) == 10
    a, b, c, hz = u["edges"][0]
    assert a < b and hz >= 1.0 and abs(c / U.euclid(a, b) - hz) < 1e-9


def test_results_whitelist():
    names = [e["name"] for e in client.get("/api/results").json()]
    assert "summary.json" in names and "showcase.json" in names
    assert client.get("/api/results/summary.json").json()[0]["experiment"] == "size"
    assert client.get("/api/results/raw_results.csv").json()[0]["experiment"] == "size"
    assert client.get("/api/results/..%2Fsearch.py").status_code in (404, 422)
    assert client.get("/api/results/nope.json").status_code == 404


def test_experiments_endpoint():
    e = client.get("/api/experiments").json()
    assert e["seeds"] == 30 and {c["experiment"] for c in e["conditions"]} >= {"size", "hazard", "heuristic"}


def test_heavy_hazard_preset_is_representative():
    p = next(x for x in PRESETS if x["id"] == "heavy-hazard")
    r = run_preset(p, trace=False)["results"]
    assert 3.0 <= r["greedy"]["cost"] / r["ucs"]["cost"] <= 5.0
    assert r["astar"]["expanded"] < 0.6 * r["ucs"]["expanded"]


def test_worst_case_preset_is_labelled_outlier():
    p = next(x for x in PRESETS if x["id"] == "heavy-hazard-worst")
    r = run_preset(p, trace=False)["results"]
    assert r["greedy"]["cost"] / r["ucs"]["cost"] > 10
    assert "outlier" in p["caption"] and "summary.hazard.heavy.greedy.mean_cost_ratio" in p["caption"]


def test_unreachable_all_algorithms_expand_same_count():
    p = next(x for x in PRESETS if x["id"] == "unreachable")
    r = run_preset(p, trace=False)["results"]
    assert not any(v["found"] for v in r.values())
    assert len({v["expanded"] for v in r.values()}) == 1
    assert "{{live.ucs.expanded}}" in p["caption"]


def test_caption_summary_tokens_resolve():
    summary = client.get("/api/results/summary.json").json()
    for p in PRESETS:
        for tok in re.findall(r"\{\{summary\.([^}:]+)(?::[^}]*)?\}\}", p["caption"]):
            exp, cond, algo, field = tok.split(".")
            assert any(r["experiment"] == exp and r["condition"] == cond and r["algo"] == algo
                       and field in r for r in summary), tok


LIVE_FIELDS = {"cost", "cost_ratio", "expanded", "expanded_pct", "generated", "hops", "max_frontier", "time_ms"}


def test_caption_live_tokens_reference_real_algorithms_and_fields():
    for p in PRESETS:
        for algo, field in re.findall(r"\{\{live\.([^.}:]+)\.([^}:]+)(?::[^}]*)?\}\}", p["caption"]):
            assert algo in p["algorithms"], (p["id"], algo)
            assert field in LIVE_FIELDS, (p["id"], field)


def test_inadmissible_heuristic_preset():
    p = next(x for x in PRESETS if x["id"] == "inadmissible-heuristic")
    assert p["algorithms"] == ["ucs", "astar", "astar_w2", "astar_h0"]
    r = run_preset(p, trace=False)["results"]
    assert r["astar"]["cost"] == pytest.approx(r["ucs"]["cost"], abs=1e-9)        # admissible: optimal
    assert r["astar_h0"]["cost"] == pytest.approx(r["ucs"]["cost"], abs=1e-9)     # h=0 is UCS
    assert r["astar_h0"]["expanded"] == r["ucs"]["expanded"]
    assert r["astar_w2"]["cost"] / r["ucs"]["cost"] >= 1.03                       # visible gap
    assert r["astar_w2"]["expanded"] < r["astar"]["expanded"]                     # the payoff
    assert "{{live.astar_w2.cost_ratio" in p["caption"] and "{{live.astar_w2.expanded" in p["caption"]


def test_find_presets_rules_reproduce_presets():
    """The scripts that chose the seeds still choose them (guards against drifting rules/code)."""
    sys.path.insert(0, os.path.join(ROOT, "web", "scripts"))
    import find_presets
    want = {x["id"]: x for x in PRESETS}
    inad = find_presets.inadmissible()
    assert inad[1] == want["inadmissible-heuristic"]["universe"]["seed"]
    assert (inad[2], inad[3]) == (want["inadmissible-heuristic"]["start"], want["inadmissible-heuristic"]["goal"])


def test_caption_showcase_tokens_resolve_to_numbers():
    showcase = client.get("/api/results/showcase.json").json()
    for p in PRESETS:
        for path in re.findall(r"\{\{showcase\.([^}:]+)(?::[^}]*)?\}\}", p["caption"]):
            v = showcase
            for k in path.split("."):
                v = v[k]
            assert isinstance(v, (int, float)), (p["id"], path)


def test_outlier_presets_say_so_in_their_captions():
    cap = {p["id"]: p["caption"] for p in PRESETS}
    assert "not typical" in cap["greedy-trap-440"] and "{{showcase.rank" in cap["greedy-trap-440"]
    inad = cap["inadmissible-heuristic"]
    assert "n=300" in inad and ">= 1.03" in inad and "closest to 1.05" in inad
    assert "above the n=1000 experiment max" in inad and "max_cost_ratio" in inad
    # the claim "above the n=1000 max" must be true for the live preset numbers
    p = next(x for x in PRESETS if x["id"] == "inadmissible-heuristic")
    r = run_preset(p, trace=False)["results"]
    summary = client.get("/api/results/summary.json").json()
    mx = next(x for x in summary if x["experiment"] == "heuristic" and x["condition"] == "n=1000" and x["algo"] == "astar_w2")["max_cost_ratio"]
    assert r["astar_w2"]["cost"] / r["ucs"]["cost"] > mx
