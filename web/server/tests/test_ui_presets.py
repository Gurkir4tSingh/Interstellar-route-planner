"""Browser test: the demo's algorithm checkboxes, panels and runs must agree with each other.

  * loading a preset ticks exactly the preset's algorithms and draws exactly those panels
  * RUN SEARCH runs every ticked algorithm
  * after a run finishes, no panel sits at READY: an algorithm that was not run says NOT RUN

Needs Playwright with Chromium (pip install playwright; playwright install chromium); skipped otherwise.
It builds the frontend and serves it on a free port, so it always tests the current source.
"""
import json
import os
import shutil
import socket
import subprocess
import sys
import time
import urllib.request

import pytest

pytest.importorskip("playwright.sync_api")
from playwright.sync_api import sync_playwright  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
WEB = os.path.join(ROOT, "web")
PRESETS = json.load(open(os.path.join(WEB, "content", "presets.json"), encoding="utf-8"))


def _free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


@pytest.fixture(scope="module")
def site():
    npm = shutil.which("npm")
    if npm is None and not os.path.isdir(os.path.join(WEB, "dist")):
        pytest.skip("npm not found and web/dist is not built")
    if npm is not None:
        built = subprocess.run([npm, "run", "build"], cwd=WEB, capture_output=True, text=True)
        assert built.returncode == 0, built.stdout + built.stderr
    port = _free_port()
    proc = subprocess.Popen([sys.executable, "-B", "-m", "uvicorn", "server.app:app", "--app-dir", "web", "--port", str(port)],
                            cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    base = f"http://127.0.0.1:{port}"
    for _ in range(60):
        try:
            urllib.request.urlopen(base + "/api/meta", timeout=1)
            break
        except Exception:
            time.sleep(0.25)
    else:
        proc.terminate()
        pytest.fail("server did not start")
    yield base
    proc.terminate()
    proc.wait(timeout=10)


@pytest.fixture(scope="module")
def browser():
    with sync_playwright() as pw:
        try:
            b = pw.chromium.launch()
        except Exception as e:                      # browser binaries not installed
            pytest.skip(f"Chromium not available: {e}")
        yield b
        b.close()


@pytest.fixture()
def page(browser):
    pg = browser.new_page(viewport={"width": 1920, "height": 1080})
    errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    yield pg
    pg.close()
    assert not errors, errors


def meta_order(site):
    return [a["id"] for a in json.load(urllib.request.urlopen(site + "/api/meta"))["algorithms"]]


def ticked(pg):
    return pg.evaluate("[...document.querySelectorAll('.algos input')].filter(c => c.checked).map(c => c.dataset.algo)")


def panels(pg):
    return pg.evaluate("window.__rp.panels().filter(p => !p.hidden).map(p => p.algo)")


def states(pg):
    return pg.evaluate("Object.fromEntries(window.__rp.panels().map(p => [p.algo, p.state]))")


def all_ran(st):
    """every panel has a run behind it: playing (searching) or finished (done). Never 'ready' / 'notrun'."""
    return all(v in ("searching", "done") for v in st.values())


def run_finished(pg):
    pg.wait_for_function("document.querySelector('button.run') && !document.querySelector('button.run').disabled "
                         "&& document.querySelector('#stepinfo').textContent !== 'NO RUN'", timeout=20000)
    pg.wait_for_timeout(300)


def tick_all(pg):
    for cb in pg.locator(".algos input").all():
        if not cb.is_checked():
            cb.check()


def registry(site, ids):
    """ids in the order the checkboxes are listed (registry order)"""
    return [a for a in meta_order(site) if a in ids]


@pytest.mark.parametrize("preset", PRESETS, ids=[p["id"] for p in PRESETS])
def test_loading_a_preset_by_click_matches_checkboxes_and_panels(site, page, preset):
    page.goto(site + "/demo/")
    page.wait_for_selector(".algos input")
    tick_all(page)                                              # start from a polluted selection
    assert len(ticked(page)) == len(meta_order(site))
    page.locator(".preset").nth(PRESETS.index(preset)).click()
    run_finished(page)
    assert ticked(page) == registry(site, preset["algorithms"]), "checkboxes must be exactly the preset's algorithms"
    assert panels(page) == preset["algorithms"], "rendered panels must be exactly the preset's algorithms, in its order"
    assert all_ran(states(page)), states(page)
    assert page.locator("#table tbody tr").count() == len(preset["algorithms"])


@pytest.mark.parametrize("preset", PRESETS, ids=[p["id"] for p in PRESETS])
def test_loading_a_preset_by_url_matches_checkboxes_and_panels(site, page, preset):
    page.goto(site + f"/demo/#preset={preset['id']}")
    page.reload()
    page.wait_for_selector(".algos input")
    run_finished(page)
    assert ticked(page) == registry(site, preset["algorithms"])
    assert panels(page) == preset["algorithms"]
    assert all_ran(states(page)), states(page)


def test_extras_ticked_after_a_preset_are_not_run_until_run_search(site, page):
    preset = next(p for p in PRESETS if p["id"] == "unreachable")
    page.goto(site + "/demo/")
    page.locator(".preset").nth(PRESETS.index(preset)).click()
    run_finished(page)
    extra = next(a for a in meta_order(site) if a not in preset["algorithms"])
    page.locator(f".algos input[data-algo='{extra}']").check()
    page.wait_for_timeout(500)
    st = states(page)
    assert st[extra] == "notrun", f"an algorithm ticked after the run must say NOT RUN, not {st[extra]!r}"
    assert "ready" not in st.values()
    # RUN SEARCH runs every ticked algorithm, the extra included
    page.click("button.run")
    run_finished(page)
    assert ticked(page) == registry(site, preset["algorithms"] + [extra])
    assert panels(page) == preset["algorithms"] + [extra], "the preset's order is kept; the new one goes last"
    assert all_ran(states(page)), states(page)
    assert page.locator("#table tbody tr").count() == len(preset["algorithms"]) + 1


def test_unticking_removes_the_panel_and_run_search_runs_the_rest(site, page):
    page.goto(site + "/demo/#preset=p100-11894")
    page.reload()
    run_finished(page)
    page.locator(".algos input[data-algo='bfs']").uncheck()
    page.click("button.run")
    run_finished(page)
    assert "bfs" not in panels(page) and "bfs" not in ticked(page)
    assert all_ran(states(page))
    assert page.locator("#table tbody tr").count() == len(ticked(page))
