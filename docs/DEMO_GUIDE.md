# Demo guide: run and screen-record on Linux (terminal + vim)

Every number below was checked against a clean copy of the repo (headless Chromium at 1920x1080, API and CLI).
Your times in ms will differ; all other numbers must match exactly. If one does not match, stop and tell the group.

## 1. One-time setup

Requirements: `python3` (3.10+) with `venv`, `node` 20.19+ or 22.12+, `npm`, `git`, a browser.

```bash
node -v                                    # must be v20.19+ or v22.12+; otherwise: nvm install 22
sudo apt install python3-venv              # Debian/Ubuntu only if `python3 -m venv` fails

cd ~/path/to/Interstellar-route-planner    # the folder that contains search.py
git pull                                   # (or unzip the final zip over the repo)

cd web
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
npm install
npm test                                   # must end with 76 passed and no TypeScript errors
cd ..
```

The root CLI (`main.py`) needs numpy, pandas, networkx and matplotlib; `web/.venv` already has them, so use
`web/.venv/bin/python main.py ...` or `source web/.venv/bin/activate`.

## 2. Recording setup (do this before you press record)

1. Screen **1920x1080**. Check: `xdpyinfo | grep dimensions` (X11) or Settings, Displays.
2. Turn notifications off. GNOME: `gsettings set org.gnome.desktop.notifications show-banners false` (undo with `true` afterwards).
3. Close every other app. Do not run `runtime_analysis.py` while recording.
4. Terminal: large font (Ctrl+Shift+`+` until about 18 to 20 pt), dark background, window about 120 columns.
5. Browser: new window, **Ctrl+0** (zoom 100%), **F11** (fullscreen), close other tabs.
6. Session type: `echo $XDG_SESSION_TYPE` (`x11` or `wayland`). It decides the capture source below.

### Recording tool (pick one)

**OBS Studio (recommended)**: `sudo apt install obs-studio`
- Settings, Video: Base and Output resolution **1920x1080**, 30 FPS.
- Settings, Output, Recording: format **mkv** (safe if OBS crashes), encoder x264, CRF 23 (or "Same as stream").
- Settings, Audio: choose your microphone. Speak a test sentence and watch the meter.
- Sources, +, **Screen Capture (PipeWire)** if Wayland, **Screen Capture (XSHM)** if X11. Capture the whole screen so the terminal and the browser both show.
- Start Recording, Stop Recording. Files go to `~/Videos`.

**ffmpeg (X11 only; does not work on Wayland)**:
```bash
ffmpeg -f x11grab -framerate 30 -video_size 1920x1080 -i :0.0 -f pulse -i default \
       -c:v libx264 -preset veryfast -crf 23 -c:a aac -b:a 128k demo_take1.mkv      # q or Ctrl+C to stop
```

### After recording: compress, join, check length (Canvas limit is 5 GB; the video must be 10 to 15 min)

```bash
ffmpeg -i demo_take1.mkv -c:v libx264 -crf 23 -preset medium -c:a aac -b:a 128k -movflags +faststart demo_take1.mp4
# join several parts (same settings for all): list them in order
printf "file '%s'\n" part1.mp4 part2.mp4 part3.mp4 > list.txt
ffmpeg -f concat -safe 0 -i list.txt -c copy final.mp4
ffprobe -v error -show_entries format=duration -of default=nw=1:nk=1 final.mp4   # seconds: 600 to 900
ls -lh final.mp4                                                                 # well under 5 GB (a rough guess for 15 min of 1080p at CRF 23 is under 1 GB)
```

## 3. Start the demo

Terminal A (leave it running):

```bash
cd ~/path/to/Interstellar-route-planner/web
npm run serve          # builds, then serves site + API on http://localhost:8000
```

Open **http://localhost:8000/demo/** in the browser. Stop later with **Ctrl+C** in Terminal A, or `npm run stop` from `web/`.
If port 8000 is busy: `PORT=8001 npm run serve` (then use 8001 in the URL), or `lsof -ti :8000 | xargs kill`.

## 4. Demo run-sheet (about 3.5 to 4 minutes)

Keys: **1 to 6** load a preset **and start it playing by itself**, **Space** pause/resume (replays once it has finished), **T** hides the caption and table, **H** hides the sidebar,
click a panel to expand it (**Esc** back). If the page is not at 1920x1080 the layout shifts; keep Ctrl+0.
Do **not** press Space after a preset: it would pause the animation. A preset plays automatically at 20 steps/s (the seed-260 race takes about 10 s; the speed box next to the slider changes it).
Changing any universe field (Hazard max, seed, and so on) rebuilds the map and clears the run ("NO RUN"); press the **RUN SEARCH** button
(bottom of the left sidebar; scroll the sidebar if it is below the fold) and it plays automatically too. The results table is filled in from the start; the animation is the visual.

| time | do | on screen you must see |
|---|---|---|
| 0:00 | Open `/demo/`. Point at: universe controls (left), four panels (UCS, Greedy, A*, BFS), the **Hazard max** box (1 to 10). | "ROUTE PLANNER DEMO", presets 1 to 6 |
| 0:30 | Press **2** (Greedy trap, seed 260). It plays by itself; wait about 10 s for the green routes. | Greedy **11** expanded, **3.24x**, cost 9,473.4. A* **56**, 2,927.9 (1.00x). UCS **105**. BFS 171, 5,985.8 (2.04x) |
| 1:15 | Same seed. Click the **Hazard max** box, type **1**, Enter. Press RUN SEARCH and let it play (about 12 s). Read the table. Type **10**, Enter, RUN SEARCH. Read it again. | Hazard max **1**: UCS 213, A* **28 (13%)**, Greedy **1.30x**, BFS 1.10x. Hazard max **10**: UCS 105, A* **56 (53%)**, Greedy **3.24x**, BFS 2.04x |
| 2:00 | Press **3** (Heavy-tailed hazard, seed 440). | UCS 229, Greedy 14 (3,481.0, about **1.60x**), A* 108, BFS 224 |
| 2:30 | Press **5** (Inadmissible heuristic, seed 779). | A* (2x h) cost **4,119.6** vs 3,970.3 (1.04x), expanded **77** vs **115**; A* (h=0) = UCS = 180 |
| 3:00 | Press **6** (Unreachable goal, seed 0). | All four expanded **34**, found = no |
| 3:20 | Switch to the terminal: the **code and CLI** segment below. | |

Optional extras if you have time: press **4** (worst case, seed 206: Greedy 7,998.4 vs 2,099.6 optimal, about 3.8x) and **1** (n=100, seed 11894).

## 5. Terminal segment: CLI and vim (about 40 seconds)

Terminal B, from the repo root. First the CLI, the same universe as preset 2:

```bash
web/.venv/bin/python main.py --n 300 --seed 260 --algo all --start 198 --goal 220 --quiet
```

You must see UCS 105 / Greedy 11 (3.24x) / A* 56 / BFS 171 (2.04x), identical to the browser (times differ).

Then show the search code in vim:

```bash
vim +57 search.py          # opens at best_first
```

Inside vim (press `Esc` first; these are all standard):

| keys | effect |
|---|---|
| `:set number` | line numbers (so you can say "line 87") |
| `:set nowrap` | no wrapped lines |
| `:syntax on` | colours, if not already on |
| `:70` then `zt` | jump to line 70 and put it at the top: `key()` is the priority, **g** for UCS (line 72), **h** for Greedy (74), **g + h** for A* (75) |
| `:80` then `zt` | the frontier (heap) and the closed set (81) |
| `:87` | `heappop`; line **88 to 89** skips stale heap entries; **90** adds to the closed set |
| `:92` | goal test |
| `:99` | the loop over neighbours: skip closed ones (100), relax the cost (102 to 110). Lines **103 to 105**: Greedy ignores cost, first discovery wins |
| `:129` | `bfs`, a plain queue |
| `Ctrl-d` / `Ctrl-u` | half page down / up |
| `/closed` then `n` | search for the closed set; `n` next match |
| `:q` | quit (it is read-only use, nothing to save) |

Suggested sentence: "UCS, Greedy and A* are the same loop. Only the priority on lines 72 to 75 changes. The closed set on line 81 makes it graph search, so each body is expanded once."

## 6. Practice and safety

- Do a dry run with the screen recorder off, using a stopwatch. The demo is 3 to 5 minutes; the whole video is 10 to 15 (7 to 10 presentation + 3 to 5 demo).
- Record the demo as its own take. Keep one extra full take as a backup in case a live step fails.
- If a number differs from the table above, do not improvise: stop, run `cd web && npm test`, and tell the group.
- If the browser shows an error or an empty page: Terminal A must still be running; reload with **Ctrl+Shift+R**.
- If the sidebar hides RUN SEARCH: scroll the sidebar, or press **H** to hide it and use the PLAY / STEP buttons under the panels.
- After recording: Ctrl+C in Terminal A, re-enable notifications (`gsettings set org.gnome.desktop.notifications show-banners true`).
