"""Shared fixtures for the real-browser tests (test_ui_*.py). Playwright is imported lazily so a machine
without it (or without Chromium) skips only these tests, not the whole folder."""
import os
import shutil
import socket
import subprocess
import sys
import time
import urllib.request

import pytest

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
WEB = os.path.join(ROOT, "web")


def _free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


@pytest.fixture(scope="session")
def site():
    """the built frontend + API on a free port"""
    pytest.importorskip("playwright.sync_api")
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


@pytest.fixture(scope="session")
def browser():
    sync_api = pytest.importorskip("playwright.sync_api")
    with sync_api.sync_playwright() as pw:
        try:
            b = pw.chromium.launch()
        except Exception as e:                      # browser binaries not installed
            pytest.skip(f"Chromium not available: {e}")
        yield b
        b.close()


@pytest.fixture()
def make_page(browser):
    """new page (own context = own sessionStorage) at a given viewport; fails the test on page errors"""
    made = []

    def make(width=1920, height=1080, touch=False, reduced_motion=False, init_script=None):
        ctx = browser.new_context(viewport={"width": width, "height": height}, has_touch=touch,
                                  reduced_motion="reduce" if reduced_motion else "no-preference")
        if init_script:
            ctx.add_init_script(init_script)                  # runs before the page's own scripts
        pg = ctx.new_page()
        errors = []
        pg.on("pageerror", lambda e: errors.append(str(e)))
        made.append((ctx, errors))
        return pg

    yield make
    for ctx, errors in made:
        ctx.close()
        assert not errors, errors


@pytest.fixture()
def page(make_page):
    return make_page(1920, 1080)
