"""Layout and colour checks across viewports, with screenshots.  Needs: pip install playwright && playwright install chromium

  1. cd web && npm run build            (or run `npm run dev` and pass http://127.0.0.1:5173)
  2. start the site:  python -m uvicorn server.app:app --app-dir web --port 8001   (from the repo root)
  3. python web/scripts/visual_check.py http://127.0.0.1:8001 [out_dir]

For every viewport it asserts: no console errors, no horizontal page overflow, the controls are
reachable (inline or via the drawer), every panel's HUD fits next to its status and the universe
cloud starts below the HUD band and fills ~85% of the free area (so they cannot overlap), canvases render at min(DPR, 2), and only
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
        c = p["cloud"]
        check(c["t"] >= p["band"] - 1, f"{tag}: {name} universe starts below the HUD band")
        check(c["l"] >= -1 and c["r"] <= p["w"] + 1 and c["b"] <= p["h"] + 1, f"{tag}: {name} universe stays inside the panel")
        check(p["leftW"] + p["statusW"] + 2 * p["pad"] <= p["w"] + 0.5, f"{tag}: {name} HUD ({p['lines']} line) fits beside the status")
        check(p["band"] <= 0.5 * p["h"], f"{tag}: {name} HUD band {p['band']}px leaves room in a {p['h']}px panel")
        # fitted to the projected bounding box: ~85% of the free area in its limiting dimension (eased, so a band)
        check(0.55 <= p["fill"] <= 0.95, f"{tag}: {name} universe fills {p['fill']:.0%} of the free area")
        check(p["state"] in ("done", "notrun"), f"{tag}: {name} panel state is {p['state']!r}, never 'ready' after a run")


def presentation_checks(browser, w, h, dpr, reduced=False):
    tag = f"pres {w}x{h}@{dpr}" + (" reduced-motion" if reduced else "")
    print(f"\n== {tag}")
    ctx = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=dpr,
                              reduced_motion="reduce" if reduced else "no-preference")
    pg = ctx.new_page()
    errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    pg.goto(f"{BASE}/")
    pg.wait_for_timeout(3500)
    secs = pg.evaluate("window.__pres.sections()")
    check(len(secs) >= 10, f"{tag}: {len(secs)} sections built")
    check(not pg.locator("#timer").is_visible(), f"{tag}: rehearsal timer hidden by default")
    pg.keyboard.press("k"); pg.wait_for_timeout(400)
    check(pg.locator("#timer").is_visible() and "ELAPSED" in pg.inner_text("#timer"), f"{tag}: K shows the timer")
    tbox = pg.locator("#timer").bounding_box()
    check(tbox is not None and tbox["x"] >= 0 and tbox["x"] + tbox["width"] <= w, f"{tag}: timer fits the viewport")
    pg.keyboard.press("k"); pg.wait_for_timeout(200)
    check(not pg.locator("#timer").is_visible(), f"{tag}: K hides the timer again")
    sw = pg.evaluate("[document.documentElement.scrollWidth, window.innerWidth]")
    check(sw[0] <= sw[1] + 1, f"{tag}: no horizontal overflow ({sw[0]} <= {sw[1]})")
    pinned = pg.evaluate("document.querySelectorAll('.pin-spacer').length")
    narrow = w < 900
    if narrow or reduced:
        check(pinned == 0, f"{tag}: nothing pinned ({'narrow' if narrow else 'reduced motion'})")
    else:
        check(pinned >= 8, f"{tag}: sections are pinned ({pinned})")
    # the text column must not be clipped (it hides its scrollbar), and the beat caption must be visible
    clipped = pg.evaluate("""() => [...document.querySelectorAll('.sec')].map(s => {
        const t = s.querySelector('.sec-text'); if (!t) return null;
        return t.scrollHeight - t.clientHeight > 4 && getComputedStyle(t).overflowY !== 'visible' ? s.id : null }).filter(Boolean)""")
    check(not clipped, f"{tag}: no clipped text columns {clipped if clipped else ''}")
    ok_dpr = pg.evaluate("[...document.querySelectorAll('canvas')].filter(c=>c.offsetWidth>0).every(c=>Math.abs(c.width/c.offsetWidth - Math.min(2, devicePixelRatio)) < 0.02)")
    check(ok_dpr, f"{tag}: canvases render at min(DPR, 2)")
    if w < 700:
        check(pg.locator("#narrow-note").is_visible(), f"{tag}: small-screen note shown")
    pg.screenshot(path=f"{OUT}/pres_{w}x{h}@{dpr}{'_rm' if reduced else ''}_title.png")
    if not narrow and not reduced:
        beats = pg.evaluate("window.__pres.beats()")
        def go_to(section_idx, k):
            pts = [b for b in beats if b["s"] == section_idx]
            pg.evaluate(f"window.__pres.scrollTo({pts[min(k, len(pts) - 1)]['y']})")
            pg.wait_for_timeout(1800)
        for name, idx, k in (("problem", 1, 4), ("heuristic", 2, 3), ("race", 3, 2), ("chart", 5, 2), ("greedy", 12, 1)):
            go_to(idx, k)
            pg.screenshot(path=f"{OUT}/pres_{w}x{h}@{dpr}_{name}.png")
        # only the section that fills the viewport (the pinned one), not a neighbour just scrolling in
        bad = pg.evaluate("""() => [...document.querySelectorAll('.sec.pinned')].filter(s => {
            const r = s.getBoundingClientRect(); const cap = s.querySelector('.beat-caption');
            if (!cap || r.top > 4 || r.bottom < innerHeight - 4) return false;
            const b = cap.getBoundingClientRect(); return b.bottom > innerHeight + 2 }).map(s => s.id)""")
        check(not bad, f"{tag}: beat caption stays on screen {bad if bad else ''}")
    else:
        pg.evaluate("window.scrollTo(0, document.querySelectorAll('.sec')[3].offsetTop)")
        pg.wait_for_timeout(1200)
        pg.screenshot(path=f"{OUT}/pres_{w}x{h}@{dpr}{'_rm' if reduced else ''}_race.png")
    check(not errors, f"{tag}: no console errors {errors[:2] if errors else ''}")
    ctx.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    for (w, h, dpr) in VIEWPORTS:
        presentation_checks(browser, w, h, dpr)
    presentation_checks(browser, 1920, 1080, 1, reduced=True)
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
            z = max(pg.evaluate("window.__rp.zoom()"))                  # per-panel zooms
            check(z > 1.5, f"{tag}: wheel zooms in (zoom {z:.2f})")
            pg.screenshot(path=f"{OUT}/{tag}_zoomed.png")
            pg.keyboard.press("f"); pg.wait_for_timeout(100)
            check(all(abs(v - 1) < 1e-6 for v in pg.evaluate("window.__rp.zoom()")), f"{tag}: F resets zoom to fit")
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
