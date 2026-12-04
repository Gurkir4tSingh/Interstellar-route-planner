"""Wheel / scroll behaviour in a real browser.

Demo, wide: over a universe panel the wheel zooms THAT panel only and never scrolls the page; outside the
panels the page scrolls normally.
Demo, narrow (< 900px, stacked panels, the page scrolls): the plain wheel and one-finger touch scroll the
page; Ctrl+wheel and two-finger pinch zoom the panel under the cursor / fingers; the same one-time
"CTRL + SCROLL TO ZOOM" hint appears on the first plain wheel over a panel.
Presentation: the plain wheel always scrolls (even over a visual) and never zooms; only Ctrl+wheel (which
is also how browsers send trackpad pinch) zooms, and then the page does not scroll and the beat progress
does not move. A "CTRL + SCROLL TO ZOOM" hint shows once per session on the first plain wheel over a visual.
F resets zoom.

Needs Playwright + Chromium (see conftest.py); skipped otherwise.
"""
import pytest


def zooms(pg):
    return pg.evaluate("window.__zoom()")


def scroll_y(pg):
    return pg.evaluate("window.scrollY")


def center(pg, selector, index=0):
    box = pg.locator(selector).nth(index).bounding_box()
    return box["x"] + box["width"] / 2, box["y"] + box["height"] / 2


# ---- demo ---------------------------------------------------------------------------------------------
def load_demo(pg, site):
    pg.goto(site + "/demo/#preset=p100-11894")
    pg.reload()
    pg.wait_for_function("window.__rp && window.__rp.panels().length === 4")
    pg.wait_for_timeout(800)


def panel_zooms(pg):
    return pg.evaluate("window.__rp.panels().map(p => p.zoom)")


def test_demo_wheel_over_a_panel_zooms_that_panel_only_and_never_scrolls(site, make_page):
    pg = make_page(1920, 1080)
    load_demo(pg, site)
    assert panel_zooms(pg) == [1, 1, 1, 1]
    x, y = center(pg, ".panel-canvas", 1)                      # the second panel
    pg.mouse.move(x, y)
    pg.mouse.wheel(0, -600)                                    # wheel up: zoom in
    pg.wait_for_timeout(300)
    z = panel_zooms(pg)
    assert z[1] > 1.3, z
    assert [z[0], z[2], z[3]] == [1, 1, 1], f"only the hovered panel may zoom: {z}"
    assert scroll_y(pg) == 0
    assert pg.evaluate("document.querySelector('main').scrollTop") == 0
    pg.mouse.wheel(0, 3000)                                    # wheel down a lot: zoom out, clamped
    pg.wait_for_timeout(300)
    assert 0.5 <= panel_zooms(pg)[1] < 1 and scroll_y(pg) == 0
    pg.keyboard.press("f")                                     # F fits every panel again
    assert panel_zooms(pg) == [1, 1, 1, 1]


def hint_shown(pg):
    return "show" in (pg.locator("#zoomhint").get_attribute("class") or "")


def test_demo_wide_wheel_over_a_panel_shows_no_hint(site, make_page):
    """wide layout: the wheel zooms, so there is nothing to explain"""
    pg = make_page(1920, 1080)
    load_demo(pg, site)
    x, y = center(pg, ".panel-canvas", 0)
    pg.mouse.move(x, y)
    pg.mouse.wheel(0, -300)
    pg.wait_for_timeout(500)
    assert panel_zooms(pg)[0] > 1 and not hint_shown(pg)


def test_demo_narrow_plain_wheel_scrolls_and_ctrl_wheel_zooms_with_a_one_time_hint(site, make_page):
    pg = make_page(800, 700)                                   # stacked layout: the page itself scrolls
    load_demo(pg, site)
    assert pg.evaluate("document.documentElement.scrollHeight") > 700, "the narrow layout should be scrollable"
    x, y = center(pg, ".panel-canvas", 0)
    pg.mouse.move(x, y)
    # plain wheel over a panel: the page scrolls, nothing zooms, the hint appears
    pg.mouse.wheel(0, 500)
    pg.wait_for_timeout(450)
    assert hint_shown(pg) and pg.locator("#zoomhint").inner_text().strip() == "CTRL + SCROLL TO ZOOM"
    pg.wait_for_timeout(1500)
    assert scroll_y(pg) > 100, "the plain wheel over a panel must scroll the page in the narrow layout"
    assert panel_zooms(pg) == [1, 1, 1, 1], "the plain wheel must not zoom in the narrow layout"
    assert not hint_shown(pg), "the hint fades after 1.5 s"
    # the hint appears once only
    pg.mouse.wheel(0, -200)
    pg.wait_for_timeout(500)
    assert not hint_shown(pg)
    # Ctrl+wheel over a panel zooms that panel only and does not scroll
    pg.evaluate("window.scrollTo(0, 0)")
    pg.wait_for_timeout(300)
    x, y = center(pg, ".panel-canvas", 0)
    pg.mouse.move(x, y)
    pg.keyboard.down("Control")
    pg.mouse.wheel(0, -600)
    pg.keyboard.up("Control")
    pg.wait_for_timeout(500)
    z = panel_zooms(pg)
    assert z[0] > 1.3 and z[1:] == [1, 1, 1], z
    assert scroll_y(pg) == 0, "Ctrl+wheel must not scroll"
    pg.keyboard.press("f")
    assert panel_zooms(pg) == [1, 1, 1, 1]


def touch_drag(pg, cdp, x, y, dy, steps=15):
    """one finger: press at (x, y), drag by dy px, release (raw touch events, as a real finger sends them)"""
    cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x, "y": y}]})
    for i in range(1, steps + 1):
        cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": x, "y": y + dy * i / steps}]})
        pg.wait_for_timeout(16)
    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    pg.wait_for_timeout(600)


def touch_pinch(pg, cdp, x, y, d0, d1, steps=15):
    """two fingers around (x, y), moving apart from d0 to d1 px (horizontal pinch)"""
    pts = lambda d: [{"x": x - d / 2, "y": y, "id": 1}, {"x": x + d / 2, "y": y, "id": 2}]
    cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": pts(d0)})
    for i in range(1, steps + 1):
        cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": pts(d0 + (d1 - d0) * i / steps)})
        pg.wait_for_timeout(16)
    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    pg.wait_for_timeout(600)


def test_demo_narrow_one_finger_scrolls_and_two_finger_pinch_zooms(site, make_page):
    pg = make_page(800, 700, touch=True)
    load_demo(pg, site)
    cdp = pg.context.new_cdp_session(pg)
    x, y = center(pg, ".panel-canvas", 0)
    # one finger dragging up over a panel scrolls the page and does not zoom
    touch_drag(pg, cdp, x, y, -300)
    assert scroll_y(pg) > 100, "one-finger touch must scroll the page in the narrow layout"
    assert panel_zooms(pg) == [1, 1, 1, 1]
    # two fingers pinching out over a panel zoom that panel only and do not scroll
    pg.evaluate("window.scrollTo(0, 0)")
    pg.wait_for_timeout(300)
    x, y = center(pg, ".panel-canvas", 0)
    touch_pinch(pg, cdp, x, y, 80, 240)
    z = panel_zooms(pg)
    assert z[0] > 1.3 and z[1:] == [1, 1, 1], f"pinch zooms the panel under the fingers only: {z}"
    assert scroll_y(pg) == 0, "a pinch must not scroll the page"


# ---- presentation -------------------------------------------------------------------------------------
def load_presentation(pg, site):
    pg.goto(site + "/")
    pg.wait_for_function("window.__pres && window.__pres.sections().length >= 10", timeout=20000)
    pg.wait_for_timeout(1500)


def ctrl_wheel(pg, dy):
    pg.keyboard.down("Control")
    pg.mouse.wheel(0, dy)
    pg.keyboard.up("Control")
    pg.wait_for_timeout(500)


def test_presentation_plain_wheel_over_a_visual_scrolls_and_never_zooms(site, make_page):
    pg = make_page(1920, 1080)
    load_presentation(pg, site)
    x, y = center(pg, ".sec[data-kind='title'] .scene-canvas")
    pg.mouse.move(x, y)
    assert scroll_y(pg) == 0 and all(z == 1 for z in zooms(pg))
    pg.mouse.wheel(0, 500)
    pg.wait_for_timeout(1500)                                  # smooth scrolling needs a moment
    assert scroll_y(pg) > 100, "the plain wheel over a visual must scroll the presentation"
    assert all(z == 1 for z in zooms(pg)), f"the plain wheel must never zoom: {zooms(pg)}"


def test_presentation_ctrl_wheel_zooms_and_does_not_scroll_or_move_beats(site, make_page):
    pg = make_page(1920, 1080)
    load_presentation(pg, site)
    # in a PINNED race section, where a leaked wheel would move the beat progress
    race = [b for b in pg.evaluate("window.__pres.beats()") if b["s"] == 3]
    pg.evaluate(f"window.__pres.scrollTo({race[1]['y']})")
    pg.wait_for_timeout(2200)
    y0, p0 = scroll_y(pg), pg.evaluate("window.__pres.progress('algorithms')")
    assert 0 < p0 < 1
    x, yy = center(pg, ".sec[data-kind='race'] .panel-canvas", 0)
    pg.mouse.move(x, yy)
    ctrl_wheel(pg, -600)
    z = zooms(pg)
    assert sum(1 for v in z if v != 1) == 1 and max(z) > 1.3, f"Ctrl+wheel zooms the one panel under the cursor: {z}"
    assert scroll_y(pg) == y0, "Ctrl+wheel must not scroll"
    assert pg.evaluate("window.__pres.progress('algorithms')") == pytest.approx(p0, abs=1e-6), "zoom must not move the beat progress"
    # the plain wheel over the same panel scrolls (progress advances) and does not zoom it further
    before = max(zooms(pg))
    pg.mouse.wheel(0, 300)
    pg.wait_for_timeout(1500)
    assert scroll_y(pg) > y0 and pg.evaluate("window.__pres.progress('algorithms')") > p0
    assert max(zooms(pg)) == before, "the plain wheel must not change zoom"
    # F resets the zoom and leaves progress alone
    p1 = pg.evaluate("window.__pres.progress('algorithms')")
    pg.keyboard.press("f")
    assert all(v == 1 for v in zooms(pg))
    assert pg.evaluate("window.__pres.progress('algorithms')") == pytest.approx(p1, abs=1e-6)


def test_presentation_ctrl_wheel_over_a_scene_zooms_it_without_scrolling(site, make_page):
    pg = make_page(1920, 1080)
    load_presentation(pg, site)
    x, y = center(pg, ".sec[data-kind='title'] .scene-canvas")
    pg.mouse.move(x, y)
    ctrl_wheel(pg, -600)
    assert max(zooms(pg)) > 1.3 and scroll_y(pg) == 0
    pg.keyboard.press("f")
    assert all(v == 1 for v in zooms(pg))


def test_presentation_zoom_hint_shows_once_per_session_and_fades(site, make_page):
    pg = make_page(1920, 1080)
    load_presentation(pg, site)
    hint = pg.locator("#zoomhint")
    assert "show" not in (hint.get_attribute("class") or "")
    x, y = center(pg, ".sec[data-kind='title'] .scene-canvas")
    pg.mouse.move(x, y)
    pg.mouse.wheel(0, 100)
    pg.wait_for_timeout(350)
    assert "show" in (hint.get_attribute("class") or "") and hint.inner_text().strip() == "CTRL + SCROLL TO ZOOM"
    pg.wait_for_timeout(2000)                                  # 1.5 s on screen, then it fades
    assert "show" not in (hint.get_attribute("class") or "")
    pg.evaluate("window.__pres.scrollTo(0)")
    pg.wait_for_timeout(1200)
    pg.mouse.move(x, y + 2)
    pg.mouse.wheel(0, 100)
    pg.wait_for_timeout(400)
    assert "show" not in (hint.get_attribute("class") or ""), "the hint appears only once per session"
