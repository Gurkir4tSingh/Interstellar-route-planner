"""Presentation correctness in a real browser: stats, beats and TODOs.

  * stat numbers are hidden until the beat that reveals them, then decode in a fixed ~600 ms and always
    end at exactly the token's resolved value; they are never left frozen mid-scramble
  * scrolling backward / reduced motion show the final value immediately
  * every beat of every section changes what is rendered compared with the previous beat
  * no rendered section contains the text TODO

Beat changes are measured with a screenshot diff of the section's visual (time and rotation are frozen by
the test hook so two renders of one state are identical) plus the stats' visibility. Needs Playwright +
Chromium (see conftest.py); skipped otherwise.
"""
import hashlib
import json
import os
import re

import pytest
from fastapi.testclient import TestClient

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))

import sys  # noqa: E402

sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "web"))
from server.app import app  # noqa: E402

client = TestClient(app)
MD = open(os.path.join(ROOT, "web", "content", "presentation.md"), encoding="utf-8").read()
PRESETS = {p["id"]: p for p in json.load(open(os.path.join(ROOT, "web", "content", "presets.json"), encoding="utf-8"))}
SUMMARY = client.get("/api/results/summary.json").json()
SHOWCASE = client.get("/api/results/showcase.json").json()
EXPERIMENTS = client.get("/api/experiments").json()

FREEZE = "window.__freeze = true"
GLIDE_MS = 1500          # the keyboard glide is 1.25 s
DECODE_MS = 600          # a stat's scramble


# ---- expected stat values, resolved independently of the frontend ---------------------------------
def fmt(v, f):
    n = int(f[1:]) if len(f) > 1 else 0
    if not f:
        return str(v)
    return {"x": f"{v:.{n}f}x", "d": f"{v:.{n}f}", "p": f"{v:.{n}f}%", "P": f"{v * 100:.{n}f}%", ",": f"{v:,.{n}f}"}[f[0]]


def value(expr):
    path, _, f = expr.partition(":")
    parts = path.strip().split(".")
    if parts[0] == "summary":
        _, exp, cond, algo, field = parts
        v = next(r for r in SUMMARY if r["experiment"] == exp and r["condition"] == cond and r["algo"] == algo)[field]
    elif parts[0] in ("showcase", "experiments"):
        v = SHOWCASE if parts[0] == "showcase" else EXPERIMENTS
        for k in parts[1:]:
            v = len(v) if (isinstance(v, list) and k == "length") else v[k]
    elif parts[0] == "run":
        _, pid, algo, field = parts
        p = PRESETS[pid]
        r = client.post("/api/run", json=dict(universe=p["universe"], start=p.get("start"), goal=p.get("goal"),
                                              algorithms=p["algorithms"], trace=False)).json()
        res, ref = r["results"][algo], r["reference"]
        v = {"cost_ratio": (res["cost"] or 0) / ref["cost"] if ref["cost"] else None,
             "expanded_pct": 100 * res["expanded"] / ref["expanded"]}.get(field, res.get(field))
    else:
        raise AssertionError(f"stat token namespace not supported by the test: {expr}")
    return fmt(v, f)


def md_stats():
    """{section id: [(label, resolved UPPERCASE text), ...]} for every stat: line in the copy file"""
    out, cur = {}, None
    for line in MD.splitlines():
        m = re.match(r"<!--\s*section:\s*([\w-]+)\s*-->", line.strip())
        if m:
            cur = out.setdefault(m.group(1), [])
        elif cur is not None and line.strip().startswith("stat:"):
            label, _, raw = line.strip()[5:].partition("|")
            expr = re.search(r"\{\{([^}]+)\}\}", raw).group(1)
            cur.append((label.strip(), value(expr).upper()))
    return {k: v for k, v in out.items() if v}


STATS = md_stats()


# ---- browser helpers --------------------------------------------------------------------------------
def load(pg, site):
    pg.goto(site + "/")
    pg.wait_for_function("window.__pres && window.__pres.sections().length >= 10", timeout=20000)
    pg.wait_for_timeout(1800)                               # title stats reveal at 0.7 s and decode for 0.6 s


def stat_state(pg, sid):
    return pg.evaluate("""(id) => [...document.querySelectorAll('#' + id + ' .stat')].map(e => (
        { final: e.dataset.final, shown: e.dataset.shown, hidden: getComputedStyle(e).visibility === 'hidden' }))""", sid)


def go(pg, y):
    pg.evaluate(f"window.__pres.scrollTo({y})")
    pg.wait_for_timeout(GLIDE_MS + DECODE_MS + 200)


def signature(pg, sid):
    """what the viewer sees of the section's visual, plus whether its stats are showing"""
    box = pg.locator(f"#{sid} .sec-visual").bounding_box()
    if box is None:                                             # a text-only section has no visual: its text is what changes
        return hashlib.md5(pg.inner_text(f"#{sid}").encode()).hexdigest(), tuple(s["hidden"] for s in stat_state(pg, sid))
    png = pg.screenshot(clip={"x": max(0, box["x"]), "y": max(0, box["y"]), "width": box["width"], "height": box["height"]})
    return hashlib.md5(png).hexdigest(), tuple(s["hidden"] for s in stat_state(pg, sid))


def beats_by_section(pg):
    """scroll position of every beat. The last beat of a pinned section is aimed 2 px inside the pin: exactly
    at its end the section starts to un-pin, and a 1 px shift would look like a change in a screenshot diff."""
    ids = pg.evaluate("window.__pres.sections()")
    pts = pg.evaluate("window.__pres.beats()")
    out = {}
    for i, sid in enumerate(ids):
        ys = [p["y"] for p in pts if p["s"] == i]
        if len(ys) > 1:
            ys[-1] -= 2
        out[sid] = ys
    return out


# ---- tests --------------------------------------------------------------------------------------------
def test_every_beat_changes_the_output_stats_are_final_and_no_todo(site, make_page):
    pg = make_page(1920, 1080, init_script=FREEZE)
    load(pg, site)
    problems = []
    for sid, ys in beats_by_section(pg).items():
        sigs = []
        for k, y in enumerate(ys):
            go(pg, y)
            where = f"{sid} beat {k + 1}/{len(ys)}"
            text = pg.inner_text(f"#{sid}")
            if "TODO" in text:
                problems.append(f"{where}: renders the text TODO: {re.findall(r'.{0,40}TODO.{0,40}', text)[:1]}")
            st = stat_state(pg, sid)
            expect = [v for _, v in STATS.get(sid, [])]
            if [s["final"] for s in st] != expect:
                problems.append(f"{where}: stat values {[s['final'] for s in st]} != resolved tokens {expect}")
            last = k == len(ys) - 1
            for s in st:
                if s["hidden"] and (s["shown"] != ""):
                    problems.append(f"{where}: a hidden stat still holds text {s['shown']!r}")
                if not s["hidden"] and s["shown"] != s["final"]:
                    problems.append(f"{where}: stat frozen mid-scramble: shows {s['shown']!r}, should be {s['final']!r}")
                if sid != "title" and st and (not s["hidden"]) != last:
                    problems.append(f"{where}: stats must appear only on the last beat (hidden={s['hidden']}, last={last})")
            sigs.append(signature(pg, sid))
            if k > 0 and sigs[k] == sigs[k - 1]:
                problems.append(f"{where}: this beat does not change the rendered output compared with the previous beat")
    assert not problems, "\n" + "\n".join(problems)


def test_a_stat_is_hidden_until_its_beat_then_always_settles(site, make_page):
    pg = make_page(1920, 1080)
    load(pg, site)
    sid = "result-size"
    ys = beats_by_section(pg)[sid]
    assert len(ys) == 3
    for y in ys[:2]:                                            # beats 1 and 2: nothing visible, not even a scramble
        go(pg, y)
        assert all(s["hidden"] for s in stat_state(pg, sid)), "stats must not appear before their beat"
    pg.evaluate(f"window.__pres.scrollTo({ys[2]})")             # reach the revealing beat
    pg.wait_for_function("(id) => [...document.querySelectorAll('#' + id + ' .stat')].every(e => getComputedStyle(e).visibility !== 'hidden')", arg=sid, timeout=4000)
    pg.wait_for_timeout(DECODE_MS + 300)                        # a decode takes ~600 ms and then it is final
    assert all(s["shown"] == s["final"] for s in stat_state(pg, sid))
    pg.wait_for_timeout(3000)                                   # and it stays final: nothing waits for another key press
    assert all(s["shown"] == s["final"] and not s["hidden"] for s in stat_state(pg, sid))


def test_scrolling_back_keeps_the_final_value_and_leaving_the_beat_hides_it(site, make_page):
    pg = make_page(1920, 1080)
    load(pg, site)
    sid = "result-size"
    ys = beats_by_section(pg)[sid]
    go(pg, ys[2])
    assert all(s["shown"] == s["final"] for s in stat_state(pg, sid))
    pg.keyboard.press("ArrowRight")                             # on to the next section's first beat
    pg.wait_for_timeout(GLIDE_MS)
    pg.keyboard.press("ArrowLeft")                              # and back: arriving backward
    pg.wait_for_timeout(250)
    st = stat_state(pg, sid)
    assert all((not s["hidden"]) and s["shown"] == s["final"] for s in st), f"backward arrival must show the final value at once: {st}"
    go(pg, ys[1])                                               # back before the revealing beat: hidden again
    assert all(s["hidden"] for s in stat_state(pg, sid))


def test_reduced_motion_shows_final_values_immediately_and_no_todo(site, make_page):
    pg = make_page(1920, 1080, reduced_motion=True)
    pg.goto(site + "/")
    pg.wait_for_function("window.__pres && window.__pres.sections().length >= 10", timeout=20000)
    pg.wait_for_timeout(500)                                    # no decode to wait for
    for sid, stats in STATS.items():
        st = stat_state(pg, sid)
        assert [s["final"] for s in st] == [v for _, v in stats], sid
        assert all((not s["hidden"]) and s["shown"] == s["final"] for s in st), f"{sid}: {st}"
    assert "TODO" not in pg.inner_text("body")
