"""Layout and colour checks across viewports, with screenshots.  Needs: pip install playwright && playwright install chromium

  1. cd web && npm run build            (or run `npm run dev` and pass http://127.0.0.1:5173)
  2. start the site:  python -m uvicorn server.app:app --app-dir web --port 8001   (from the repo root)
  3. python web/scripts/visual_check.py http://127.0.0.1:8001 [out_dir]

For every viewport it asserts: no console errors, no horizontal page overflow, the controls are
reachable (inline or via the drawer), every panel's HUD fits next to its status and the universe
sphere starts below the HUD band (so they cannot overlap), canvases render at min(DPR, 2), and only
the accent token is ever coloured. 1920x1080 additionally covers expand/zoom/fit and no-route.
"""
import os
import sys

from playwright.sync_api import sync_playwright

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8001").rstrip("/")
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), "..", "visual_out")
os.makedirs(OUT, exist_ok=True)

# (width, height, device pixel ratio)
VIEWPORTS = [(1920, 1080, 1), (1920, 960, 1), (1536, 730, 1.25), (1366, 768, 1), (1280, 600, 1),
             (2560, 1440, 1), (1440, 900, 2), (800, 700, 1), (600, 800, 1)]

try:
    from PIL import Image
except ImportError:
    Image = None

failures = []


def check(ok, msg):
    print(("  ok   " if ok else "  FAIL ") + msg)
    if not ok:
        failures.append(msg)


def coloured_pixels(path):
    """Accent-like pixels: green clearly dominant. (Not 'any non-grey': Windows ClearType puts equal
    red/blue fringes on text, which is a rendering artefact, not colour.)"""
    if Image is None:
        return None
    im = Image.open(path).convert("RGB")
    px = im.get_flattened_data() if hasattr(im, "get_flattened_data") else im.getdata()
    return sum(1 for r, g, b in px if g - max(r, b) > 90)


def seek_end(pg):
    pg.eval_on_selector("#scrub", "e => { e.value = e.max; e.dispatchEvent(new Event('input')); }")
    pg.wait_for_timeout(400)


def layout_asserts(pg, tag):
    panels = pg.evaluate("window.__rp.panels()")
    vis = [p for p in panels if not p["hidden"]]
    check(len(vis) > 0, f"{tag}: {len(vis)} visible panels")
    for p in vis:
        name = p["algo"]
        check(p["sphere"]["cy"] - p["sphere"]["r"] >= p["band"] - 0.5, f"{tag}: {name} universe starts below the HUD band")
        check(p["leftW"] + p["statusW"] + 2 * p["pad"] <= p["w"] + 0.5, f"{tag}: {name} HUD ({p['lines']} line) fits beside the status")
        check(p["band"] <= 0.5 * p["h"], f"{tag}: {name} HUD band {p['band']}px leaves room in a {p['h']}px panel")
        check(p["sphere"]["r"] >= 40, f"{tag}: {name} universe radius {p['sphere']['r']:.0f}px")


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    for (w, h, dpr) in VIEWPORTS:
        tag = f"{w}x{h}@{dpr}"
        print(f"\n== {tag}")
        ctx = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=dpr)
        pg = ctx.new_page()
        errors = []
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)

        pg.goto(f"{BASE}/demo/")
        pg.wait_for_timeout(900)
        shot = f"{OUT}/{tag}_idle.png"
        pg.screenshot(path=shot)
        n = coloured_pixels(shot)
        if n is not None:
            check(n == 0, f"{tag}: idle page has no colour ({n} coloured px)")

        # controls reachable
        drawer_mode = w < 1400
        if drawer_mode:
            check(pg.locator("#drawer").is_visible(), f"{tag}: CONTROLS button visible")
            pg.click("#drawer"); pg.wait_for_timeout(400)
        box = pg.locator("#controls").bounding_box()
        check(box is not None and box["x"] >= -1 and box["x"] + 40 < w, f"{tag}: sidebar reachable ({'drawer' if drawer_mode else 'inline'})")
        pg.screenshot(path=f"{OUT}/{tag}_controls.png")
        if drawer_mode:
            pg.keyboard.press("Escape"); pg.wait_for_timeout(300)

        # preset 2 (greedy trap) at the end of playback: route lit, stamp shown
        pg.goto(f"{BASE}/demo/#preset=greedy-trap-440"); pg.reload()
        pg.wait_for_timeout(1500)
        pg.click("#play")                      # pause
        seek_end(pg)
        layout_asserts(pg, tag)
        shot = f"{OUT}/{tag}_trap_end.png"
        pg.screenshot(path=shot)
        n = coloured_pixels(shot)
        if n is not None:
            check(n > 200, f"{tag}: route + stamp use the accent colour ({n} coloured px)")
        sw = pg.evaluate("document.documentElement.scrollWidth"), pg.evaluate("window.innerWidth")
        check(sw[0] <= sw[1] + 1, f"{tag}: no horizontal overflow (scrollWidth {sw[0]} <= {sw[1]})")
        dpr_ok = pg.evaluate("[...document.querySelectorAll('.panel-canvas')].filter(c=>c.offsetWidth>0).every(c=>Math.abs(c.width/c.offsetWidth - Math.min(2, devicePixelRatio)) < 0.02)")
        check(dpr_ok, f"{tag}: canvases render at min(DPR, 2)")
        check(not errors, f"{tag}: no console errors {errors[:2] if errors else ''}")

        if (w, h) in ((1920, 1080), (1920, 960)):
            # expand a panel, zoom, fit, collapse; playback keeps running
            pg.keyboard.press("Alt+Digit2"); pg.wait_for_timeout(500)
            check(pg.evaluate("window.__rp.expanded()") is not None, f"{tag}: Alt+2 expands a panel")
            check(len([p for p in pg.evaluate("window.__rp.panels()") if not p['hidden']]) == 1, f"{tag}: expanded view shows one panel")
            layout_asserts(pg, tag + " expanded")
            pg.screenshot(path=f"{OUT}/{tag}_expanded.png")
            pg.mouse.move(w / 2, h / 2)
            pg.mouse.wheel(0, -600); pg.wait_for_timeout(200)
            z = pg.evaluate("window.__rp.zoom()")
            check(z > 1.5, f"{tag}: wheel zooms in (zoom {z:.2f})")
            pg.screenshot(path=f"{OUT}/{tag}_zoomed.png")
            pg.keyboard.press("f"); pg.wait_for_timeout(100)
            check(abs(pg.evaluate("window.__rp.zoom()") - 1) < 1e-6, f"{tag}: F resets zoom to fit")
            pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
            check(pg.evaluate("window.__rp.expanded()") is None, f"{tag}: Esc returns to the grid")

            # no route: monochrome, inverted stamp, dashed hull
            pg.goto(f"{BASE}/demo/#preset=unreachable"); pg.reload()
            pg.wait_for_timeout(1500)
            pg.click("#play"); seek_end(pg)
            shot = f"{OUT}/{tag}_noroute.png"
            pg.screenshot(path=shot)
            n = coloured_pixels(shot)
            if n is not None:
                check(n == 0, f"{tag}: no-route stays fully monochrome ({n} coloured px)")
        ctx.close()
    browser.close()

print()
print("ALL CHECKS PASSED" if not failures else f"{len(failures)} CHECK(S) FAILED:\n  " + "\n  ".join(failures))
sys.exit(1 if failures else 0)
