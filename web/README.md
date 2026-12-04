# Interstellar Route Planner: web UI

A presentation (`/`) and a live demo (`/demo`) for the SOFE 3720 project. **The browser only draws what
the Python backend returns.** UCS, Greedy, A*, BFS and the universe generator stay our own Python code in
the repo root; nothing here re-implements a search.

```
browser (Vite + TypeScript, plain DOM + Canvas 2D, GSAP + Lenis)
   |  /api/meta  /api/universe  /api/run  /api/results  /api/experiments
FastAPI (web/server)  --imports-->  search.py  universe.py  experiments.py   results/*.json
```

- **Presentation `/`**: a scroll-driven deck in the order of the grading rubric. Every number comes from `results/` or a live run.
- **Demo `/demo`**: controls built from `/api/meta`, a race of synchronized panels, a results table, presets.

## Set up once

From the repo root (the folder with `search.py`):

```
cd web
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt        # Windows
# .venv/bin/python -m pip install -r requirements.txt          # macOS / Linux
.venv\Scripts\python -m playwright install chromium            # Windows; macOS / Linux: .venv/bin/python -m playwright install chromium
npm install
```

The `playwright install chromium` step is needed for the **browser tests** (`npm test`) and `scripts/visual_check.py`.
**Without it the browser tests are skipped, not failed**: the rest of `npm test` still runs, so a skipped browser test
means "not checked on this machine", not "passed". If you see `skipped` for `test_ui_*.py`, run the command above.

## Run

| command (in `web/`) | what it does |
|---|---|
| `npm run dev` | FastAPI on :8000 and the Vite dev server on :5173. Open http://localhost:5173 (hot reload for the frontend; **restart after editing Python**, the API does not auto-reload) |
| `npm run serve` | builds the site, then FastAPI serves site + API on **:8000** (http://localhost:8000, demo at `/demo/`). Use this for recording |
| `npm run stop` | stops every server a launcher started (also works if you closed its terminal). `PORT=8001 npm run stop` stops only that port's |
| `npm test` | `pytest` (course tests + web tests) then the TypeScript typecheck |
| `PORT=8001 npm run serve` | another port, if 8000 is busy (PowerShell: `$env:PORT=8001; npm run serve`) |

Re-run `python experiments.py` and `python analyze.py` in the repo root and **reload the page**: the charts,
numbers and results sections update, nothing to rebuild.

## Keys

| presentation `/` | |
|---|---|
| `→` `←` (or PageDown/PageUp) | next / previous **beat** |
| `Shift` + `→` `←` | next / previous **section** |
| `D` | open the demo |
| `H` | hide the header, progress bar and index |
| `K` | **rehearsal timer**: elapsed time since you left the title, time left to 10:00, current section / total. `Shift+K` resets it |
| `G` / `S` | glow / scanlines (both off by default) |
| plain wheel | always scrolls the presentation, even over a visual. The first time you wheel over a visual a hint says `CTRL + SCROLL TO ZOOM` |
| `Ctrl` + wheel (or trackpad pinch) · `F` | zoom the visual under the cursor (the page and beat progress do not move) · reset every zoom |

| demo `/demo` | |
|---|---|
| `1`-`6` | load preset |
| `Space` · `,` `.` · `R` | play/pause · step back/forward · reset |
| click a panel · `Alt+1`-`6` · `Esc` | expand a panel · expand by number · back to the grid |
| wheel / pinch over a panel · `F` | zoom **that panel only**, never scrolls the page (outside the panels the page scrolls normally) · fit every panel |
| narrow demo (< 900px, stacked panels) | the plain wheel and one-finger touch scroll the page; `Ctrl` + wheel and two-finger pinch zoom the panel under the cursor / fingers (first plain wheel shows a `CTRL + SCROLL TO ZOOM` hint, once per session) |
| drag | orbit (all panels share one camera) |
| `H` | hide the sidebar (a drawer button on narrower screens) |
| `T` | hide the caption and table, giving the race the full height |

## Recording checklist (1920x1080)

Before:
1. `git pull`, then `cd web && npm test`. Everything must pass. If you changed experiments, run `python experiments.py && python analyze.py` first.
2. `cd web && npm run serve`, then open **http://localhost:8000** in a fresh browser window.
3. Browser zoom **100%** (`Ctrl+0`), **F11** fullscreen, close other tabs, mute notifications. Capture at 1920x1080.
4. Rehearse with **`K`** (timer). The talk is 7-10 min plus a 3-5 min demo. Too long? Set `enabled: false` on a section in `src/sections/registry.ts` (or `exclude: ['distance']` on the results entry) and rebuild with `npm run serve`.
5. Unfinished copy shows as `TODO` on screen, and `npm test` fails if any rendered section contains it. Add or change copy only in `content/presentation.md`.

While recording:
- Press **`H`** to hide the chrome and **`K`** again to hide the timer. `G` and `S` stay off.
- Presentation: `→` per beat. The race and the greedy shatter play as you scroll, so scroll forward, not back, through them.
- Press **`D`** for the demo. `1`-`6` load presets; `T` gives the race the full height; Click a panel to expand it.

After:
- `Ctrl+C` in the terminal running `npm run serve`, or `npm run stop` from `web/`.
- If something still answers on :8000 / :5173 (started another way):
  Windows `Get-NetTCPConnection -LocalPort 8000,5173 -State Listen | Select OwningProcess` then `Stop-Process -Id <pid>`;
  macOS/Linux `lsof -ti :8000,:5173` then `kill <pid>`.

## How to add things

**An algorithm** (appears in the demo and can be used in presets and experiments, no frontend edit)
1. Implement it in `search.py`, returning a `Result`. If it has a `record_trace` option, append `(node, g, frontier_size, children)` per expansion, once per `expanded += 1`.
2. Add it to `ALGO_LABEL` and to the `run_algo()` dispatch.
3. `tests/test_trace.py` loops over every algorithm in `ALGO_LABEL` and checks `len(trace) == expanded`, so the trace requirement is enforced.

**A universe parameter**: add the argument to `universe.generate_universe`, a range in `server/params.py` (`int`, `float` or `choice`) and the field in `UniverseParams` in `server/app.py`. The control appears.

**An experiment**
1. Add it to `conditions()` in `experiments.py`, re-run `python experiments.py && python analyze.py`.
2. A results section appears automatically with the default charts. Give it its own copy with a block `<!-- section: result-<experiment> -->` in `content/presentation.md` (until then it shows a TODO).
3. Optional: tune its charts with one entry in `EXPERIMENTS` in `src/charts/defs.ts`; add a column to `METRICS` there.

**A presentation section**: one config object in `src/sections/registry.ts` (`kind`, `preset`, `beats`, `pin`) and a block `<!-- section: id -->` in `content/presentation.md`. Kinds: `title`, `problem`, `heuristic`, `race`, `chart`, `methodology`, `text`. A new kind is one module (see `src/sections/types.ts`) registered in `KINDS`.

**A demo preset**: one object in `content/presets.json`. Add an `expect` block with the exact numbers: `web/server/tests/test_api.py` checks it against the Python code, so a preset cannot drift. Presets picked by a rule live in `scripts/find_presets.py`, which records the rule.

**Stats** (`stat: LABEL | {{token}}`) are hidden until the beat that reveals them, then decode over ~600 ms (time-based, never scroll-scrubbed) and end on the exact value; backward scrolling and reduced motion show the final value immediately.

**Copy and numbers**: all text is in `content/presentation.md` (sections `<!-- section: id -->`, captions `<!-- beat: name -->`, big numbers `stat: LABEL | {{token}}`). Numbers are written as tokens so they always come from real data:

| token | source |
|---|---|
| `{{summary.hazard.heavy.greedy.mean_cost_ratio:x2}}` | a row of `results/summary.json` (`experiment.condition.algo.field`) |
| `{{run.heavy-hazard.greedy.cost_ratio:x2}}` | the run of a preset (`presetId.algo.field`) |
| `{{showcase.rank:d}}` · `{{experiments.seeds}}` | `results/showcase.json` · `experiments.py` |
| `{{scene.h}}` | filled by the animated scene itself (heuristic and problem sections) |

Formats: `x2` = 2 decimals + "x", `d` integer, `p0` value already a percentage, `P0` fraction → percent, `,1` thousands separators. `web/server/tests/test_content.py` fails if a token, section id or beat name no longer matches the data or the registry.

**Colour**: the only colour is `--accent` in `src/styles/base.css`, used for the found route, the ship on it and the ROUTE FOUND stamp. Set it to `#fff` to remove colour.

## Tests and visual checks

- `npm test`: course tests, trace tests, API parity (the API returns exactly what `run_algo` and `main.py` print), preset expectations, copy validation, the heuristic scene (h <= h*, consistency, cross-checked with Dijkstra), real-browser checks (skipped if Chromium is not installed, see Set up): the demo's checkboxes, panels and runs agree for every preset, and the wheel/touch behaviour (wide demo, narrow demo with real touch events, presentation), and the presentation itself (every beat of every section changes the picture, stat numbers stay hidden until their beat and always settle on the exact resolved value, no `TODO` anywhere), and the typecheck.
- `python web/scripts/visual_check.py http://localhost:8000` (needs `pip install playwright pillow` and `playwright install chromium`): 9 viewports from 600x800 to 2560x1440 including a 1536x730 laptop at 125% and 1440x900 at DPR 2, for both pages, plus reduced motion. It asserts no overflow, no HUD/universe overlap, no clipped text, DPR-correct canvases, no console errors, and that colour appears only where allowed. Screenshots go to `web/visual_out/`.

## Layout of `web/`

```
server/    FastAPI: app.py, registry.py (meta), params.py (ranges), runner.py, universes.py, results.py, tests/
content/   presentation.md (all copy), presets.json
src/
  core/      api, tokens, content parser, formats        gfx/      camera, renderer, playback, effects, scene canvas
  demo/      controls, stage, panel, table, main          sections/ registry + one module per section kind
  charts/    chart engine + metric/experiment registry    presentation/main.ts   scroll, keys, timer
  type/      Hershey Simplex stroke font                  styles/   base, demo, presentation
scripts/   dev.mjs (launcher), stop.mjs, find_presets.py, visual_check.py, vendor_hershey.py
```

## Notes

- The search algorithms and metrics are unchanged. The only edit outside `web/` is the opt-in `record_trace` in `search.py` (off by default; `tests/test_trace.py` proves it changes no metric).
- Designed for a 1920x1080 recording. Other sizes are usable and scale with `rem`, but are not pixel-matched.
- Each panel fits the projected 2D bounding box of the universe to ~85% of the free area below the HUD, easing as it rotates. At 1080p the 2x2 race is still height-limited (about 320px panels with the table showing): `T` in the demo hides the table for larger universes.
- A panel for an algorithm that is ticked but was not part of the last run says NOT RUN until you press RUN SEARCH.
- Fonts: IBM Plex Mono (self-hosted via `@fontsource`); headings use Hershey Simplex stroke data (public domain) vendored from the MIT-licensed `hersheytext` package.
