"""presentation.md must stay valid as results, presets and sections change: every {{token}} resolves
against real data, every section id/beat matches sections/registry.ts."""
import json
import os
import re
import sys

import pytest

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "web"))

from fastapi.testclient import TestClient  # noqa: E402

from server.app import app  # noqa: E402

client = TestClient(app)
MD = open(os.path.join(ROOT, "web", "content", "presentation.md"), encoding="utf-8").read()
REGISTRY = open(os.path.join(ROOT, "web", "src", "sections", "registry.ts"), encoding="utf-8").read()
PRESETS = {p["id"]: p for p in json.load(open(os.path.join(ROOT, "web", "content", "presets.json"), encoding="utf-8"))}
SUMMARY = client.get("/api/results/summary.json").json()
SHOWCASE = client.get("/api/results/showcase.json").json()
EXPERIMENTS = client.get("/api/experiments").json()
LIVE_FIELDS = {"cost", "cost_ratio", "expanded", "expanded_pct", "generated", "hops", "max_frontier", "time_ms"}
SCENE_TOKENS = {"problem": {"dist", "hazard", "cost"}, "heuristic": {"h", "hstar", "c", "h1"}}   # filled by the scenes
FORMAT = re.compile(r"^[xdpP,]\d?$")          # e.g. x2, d, p0, P0, ,1  (digit = decimals, optional)


def sections():
    out, cur = {}, None
    for line in MD.splitlines():
        m = re.match(r"<!--\s*section:\s*([\w-]+)\s*-->", line.strip())
        if m:
            cur = out.setdefault(m.group(1), [])
        elif cur is not None:
            cur.append(line)
    return {k: "\n".join(v) for k, v in out.items()}


def resolve_ok(expr, section_id):
    path, _, fmt = expr.partition(":")
    parts = path.strip().split(".")
    if fmt and not FORMAT.match(fmt):
        return f"bad format {fmt!r}"
    head = parts[0]
    if head == "summary":
        if len(parts) != 5:
            return "summary tokens are summary.<experiment>.<condition>.<algo>.<field>"
        _, exp, cond, algo, field = parts
        row = next((r for r in SUMMARY if r["experiment"] == exp and r["condition"] == cond and r["algo"] == algo), None)
        if row is None:
            return "no such summary row"
        return None if isinstance(row.get(field), (int, float)) else f"summary field {field!r} is not a number"
    if head == "run":
        if len(parts) != 4:
            return "run tokens are run.<presetId>.<algo>.<field>"
        _, pid, algo, field = parts
        if pid not in PRESETS:
            return f"unknown preset {pid!r}"
        if algo not in PRESETS[pid]["algorithms"]:
            return f"preset {pid!r} does not run {algo!r}"
        return None if field in LIVE_FIELDS else f"unknown field {field!r}"
    if head in ("showcase", "experiments"):
        v = SHOWCASE if head == "showcase" else EXPERIMENTS
        for k in parts[1:]:
            if isinstance(v, list):
                if k == "length":
                    v = len(v)
                    break
                v = v[int(k)]
            else:
                if k not in v:
                    return f"no key {k!r}"
                v = v[k]
        return None if isinstance(v, (int, float)) else "not a number"
    if head == "scene":
        return None if parts[1] in SCENE_TOKENS.get(section_id, set()) else f"section {section_id!r} does not provide scene.{parts[1]}"
    return f"unknown token namespace {head!r}"


def test_every_token_resolves():
    problems = []
    for sid, body in sections().items():
        for expr in re.findall(r"\{\{([^}]+)\}\}", body):
            err = resolve_ok(expr, sid)
            if err:
                problems.append(f"[{sid}] {{{{{expr}}}}}: {err}")
    assert not problems, "\n".join(problems)


def test_every_registry_section_has_copy_and_vice_versa():
    reg_ids = re.findall(r"\bid:\s*'([\w-]+)'", REGISTRY)
    reg_ids = [i for i in reg_ids if i != "results"]                      # 'results' expands to result-<experiment>
    copy_ids = set(sections())
    experiments = {r["experiment"] for r in SUMMARY}
    for i in reg_ids:
        assert i in copy_ids, f"section {i!r} is in sections/registry.ts but has no block in presentation.md"
    for i in copy_ids:
        ok = i in reg_ids or (i.startswith("result-") and i[len("result-"):] in experiments)
        assert ok, f"presentation.md has a block {i!r} that matches no section (registry or summary.json experiment)"
    for e in experiments:
        assert f"result-{e}" in copy_ids, f"experiment {e!r} in summary.json has no result-{e} copy block (it will show a TODO)"


def test_beats_in_copy_match_registry():
    for sid, body in sections().items():
        for beat in re.findall(r"<!--\s*beat:\s*([\w-]+)\s*-->", body):
            assert f"'{beat}'" in REGISTRY, f"[{sid}] beat {beat!r} is in the copy but not in registry.ts beats"


def test_no_leftover_unfinished_markers_except_todo():
    assert "lorem" not in MD.lower()
    for bad in ("Unleash", "Revolutionize", "Seamless"):
        assert bad.lower() not in MD.lower()


def test_copy_has_no_todo_left():
    """nothing in presentation.md may render as TODO (comments are not rendered, so they are ignored)"""
    body = re.sub(r"<!--.*?-->", "", MD, flags=re.S)
    todos = [l.strip() for l in body.splitlines() if "TODO" in l]
    assert not todos, "unfinished copy would show on screen:\n  " + "\n  ".join(todos)


def test_every_algorithm_in_all_runs_agree_on_solvability():
    """the analysis copy says every algorithm found a route in the same share of instances"""
    by = {}
    for r in SUMMARY:
        by.setdefault((r["experiment"], r["condition"]), set()).add(round(r["success_rate"], 9))
    assert all(len(v) == 1 for v in by.values()), [k for k, v in by.items() if len(v) != 1]
