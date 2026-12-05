# Presentation script (final video, SOFE 3720)

Video: **10 to 15 minutes** = presentation 7 to 10 min + demo 3 to 5 min. Every member speaks. Due **Mon Dec 7, midnight** (late submissions are docked).
Plan: slides 1 to 13 about **7:50** spoken (about 1,180 words at 150 words per minute) + demo about **4:00** = about **12 minutes**.

| slide | speaker | topic | time |
|---|---|---|---|
| 1 | Gurkirat | title and overview | 0:25 |
| 2 | Gurkirat | problem formulation | 0:30 |
| 3 | Gurkirat | the four algorithms | 0:35 |
| 4 | Gurkirat | the heuristic | 0:35 |
| 5 | Ishaan | experimental design | 0:25 |
| 6 | Ishaan | result: map size | 0:35 |
| 7 | Ishaan | result: hazard range (key result) | 0:40 |
| 8 | Nicholas | result: hazard shape | 0:30 |
| 9 | Nicholas | result: two factors at once | 0:30 |
| 10 | Nicholas | A* heuristic experiment | 0:40 |
| 11 | Ryan | run time | 0:40 |
| 12 | Ryan | failure cases | 0:35 |
| 13 | Ryan | conclusions and limits | 0:35 |
| 14 | Ryan (+ everyone, one preset each if you like) | live demo | 3:30 to 4:00 |

Tips: say numbers slowly and point at them with the cursor; do not read the slide, say the sentence; one breath between slides; if you run long, cut the last sentence of slides 6, 8 and 11 first.

---

## Slide 1: title (Gurkirat, 0:25)

> Hi, we are Gurkirat, Ishaan, Nicholas and Ryan. Our project is the Interstellar Route Planner. We built four search algorithms from scratch: UCS, Greedy, A star and BFS, and compared them on thousands of random 3D universes. After Phase 2 we made the hazard multiplier a decimal between 1 and 10 and re-ran every experiment. We cover the techniques, the evaluation, the results and conclusions, and then a live demo.

## Slide 2: problem formulation (Gurkirat, 0:30)

*Point at the table, then at the green line on the map.*

> We model space as a graph. A state is the body the ship is at, and an action is flying one link to a neighbour. A link costs its distance times a hazard, now a decimal from 1.0 to 10.0. The goal test is being at the goal body. About ten percent of the bodies are obstacles, removed together with their links, so some goals are unreachable. Everything is generated from a seed, so every experiment is reproducible. The green line is the cheapest route.

## Slide 3: algorithms (Gurkirat, 0:35)

> We implemented four algorithms ourselves. UCS expands the cheapest path first and is optimal. Greedy follows only the straight-line distance: very few nodes, but it can be misled. A star adds the cost so far to the heuristic, and stays optimal when the heuristic never overestimates. BFS counts links only and ignores cost. On a 1000-body map with hazard 1 to 10: Greedy expands 5 percent of UCS's nodes but pays 1.44 times the optimal cost; A star is always optimal, at 73 percent of the nodes; BFS expands 79 percent and still costs 1.32 times.

## Slide 4: the heuristic (Gurkirat, 0:35)

> Our heuristic is the straight-line 3D distance to the goal. It is admissible because hazard is at least 1, so no route is cheaper than the straight line. It is consistent by the triangle inequality, so A star never reopens a body. We checked UCS and A star against networkx Dijkstra on all 1,860 instances: zero mismatches. The key point: with no hazard the optimal route costs about 1.6 times the straight line; with hazard 1 to 10, about 7.3 times. The heuristic is still correct, but much weaker.

## Slide 5: experimental design (Ishaan, 0:25)

> We ran 11 experiments: six change one factor at a time, three test the heuristic, and two are combined sweeps. That is 62 conditions with 30 random seeds each, so 1,860 maps and 7,500 runs. All algorithms get the identical map, start and goal, so any difference comes from the algorithm. We report means with 95 percent confidence intervals using Student's t, because 30 seeds is a small sample.

## Slide 6: size (Ishaan, 0:35)

> First result: map size, with hazard 1 to 10. Read nodes expanded relative to UCS, with the 95 percent interval. A star is always optimal and expands 71 to 84 percent of UCS's nodes, so it saves roughly 16 to 29 percent at every size. Greedy expands far fewer, 5 percent at 1000 bodies, but its route costs 1.26 to 1.65 times optimal and gets worse on bigger maps. Its wide interval at 2,500 comes from a few maps that send it far off course.

## Slide 7: hazard range, the key new result (Ishaan, 0:40)

*Slow down here: this is the result the TA asked for.*

> This is the key new result, from the hazard range the TA asked for. We varied the maximum hazard from 1, which means no hazard, to 10. With no hazard the straight line is nearly exact and A star expands only 19 percent of UCS's nodes. At maximum 10 it expands 73 percent. Neighbouring intervals do not overlap, so the trend is real, and the maps are identical in every row. Greedy's route is 12 percent worse with no hazard and 44 percent worse at 10; BFS is 8 to 32 percent worse. A star is exactly optimal throughout.

## Slide 8: hazard shape (Nicholas, 0:30)

> Hazard can take different shapes, all between 1 and 10: constant, uniform, exponential with mostly mild links, and heavy-tailed with rare dangerous ones. A star expands 19 percent with no hazard, 43 with heavy tails, 55 with exponential and 73 with uniform. That order matches how far the true cost is above the straight line: 1.6, 2.8, 3.7 and 7.3. Heavier tails hurt the cheap algorithms: Greedy goes from 1.12 to 1.60 times optimal, with a worst case of 3.0.

## Slide 9: two factors at once (Nicholas, 0:30)

> We also varied two factors together. On the left, size and hazard: hazard shifts A star by about 50 points at every size, while size shifts it by only 10 to 15. On the right, link density and obstacles: sparser maps and more obstacles force detours, so A star prunes less, from 63 up to 90 percent. Careful with the top-right cell: only 14 of 30 maps are solvable there. We left out 2 links per body, where almost no map is solvable.

## Slide 10: A* heuristic experiment (Nicholas, 0:40)

> This is our A star heuristic experiment: we scale the heuristic by a weight w. With w equal to 1 it is admissible and optimal. Above 1 it can overestimate, so we lose the guarantee but expand fewer nodes. At hazard 1 to 10 the true cost is about 7.3 times the distance, so w equal to 2 is still optimal on 97 percent of maps, with 52 percent of the nodes. At hazard 1 to 3, overestimating hurts sooner: w equal to 5 is optimal on only 23 percent of maps and costs 10 percent extra. The safe amount of inflation depends on the true cost-to-distance ratio.

## Slide 11: run time (Ryan, 0:40)

> Run time was a priority. We took the fastest of 7 repeats on 30 maps per size. Run time is not the same as nodes expanded. A star expands about 25 percent fewer nodes but saves only 10 to 17 percent of the time, because each node costs a heap operation and a heuristic lookup. BFS expands many nodes but each one is cheap. Greedy is fastest, 2 to 5 percent of UCS's time, but over half of that is building the distance table. Time grows roughly linearly with size. Single timings are noisy, so we use ratios.

**Before recording**: re-run `python runtime_analysis.py` on your own machine (no other work meanwhile) and use *your* ratios if they differ. The figures above were measured in a cloud sandbox.

## Slide 12: failure cases (Ryan, 0:35)

> Failure cases. First, no route: 156 of 1,860 maps have an unreachable goal, mostly sparse or obstacle-heavy ones, and all algorithms agree. Second, suboptimal answers: Greedy is not optimal on 90 percent of solvable runs, worst case 4.28 times optimal; BFS is similar. A star with the straight line was optimal in all 1,704 runs; the 2d version failed on 19 of 180 when hazard was capped at 2. The picture, seed 260, is our illustration: the third worst of 496 maps. A typical map is about 1.5 times.

## Slide 13: conclusions and limits (Ryan, 0:35)

> Conclusions. One: A star is the safe choice, optimal on all 1,704 runs. Two: its saving depends on hazard, 19 percent of UCS's nodes with none and 73 percent with hazard 1 to 10; hazard matters more than size. Three: Greedy and BFS trade route quality for speed, with Greedy up to 4.3 times optimal on one map. Four: inflating the heuristic buys nodes, not optimality. Limits: synthetic maps, noisy Python timings, a heuristic that ignores hazard, and mostly unsolvable sparse maps. A hazard-aware heuristic is untested future work. Now the demo.

---

## Demo narration (slide 14 on screen for 5 s, then switch to the screen recording; about 3:30 to 4:00)

Follow `docs/DEMO_GUIDE.md` section 4 for the exact keys. Say these sentences while doing each step.

**0:00, the screen (Ryan).**
> This is our demo. On the left the universe controls, including the Hazard max box that sets the top of the multiplier from 1 to 10. On the right, the same universe is shown four times, one panel per algorithm, so they race side by side.

**0:30, preset 2, greedy trap (Ryan).** *Press 2; it plays by itself, about 10 seconds.*
> Preset two, seed 260. Watch Greedy: it dives at the goal and finishes after only 11 nodes, but its route costs 3.24 times the optimal. A star returns the optimal route after 56 nodes; UCS needs 105. BFS expands 171 and its route costs 2.04 times. Same universe, same start and goal, four different answers.

**1:15, hazard max 1 then 10 (Ishaan).** *Type 1 in Hazard max, Enter, RUN SEARCH; read the table; type 10, Enter, RUN SEARCH; read the table.*
> Now the same seed with the hazard limit at 1, so no hazard. A star expands 28 of UCS's 213 nodes, 13 percent, and Greedy is only 1.30 times optimal. Set the limit to 10: A star now needs 56 of 105, 53 percent, and Greedy goes to 3.24 times. That is slide 7 happening live: more hazard, weaker heuristic, less pruning.

**2:00, preset 3, heavy-tailed hazard (Nicholas).** *Press 3.*
> Preset three, seed 440, heavy-tailed hazard: a few very dangerous links. Greedy is about 1.6 times optimal, A star still optimal with 108 nodes against 229 for UCS.

**2:30, preset 5, inadmissible heuristic (Nicholas).** *Press 5.*
> Preset five tests the heuristic. With h equal to 2 times distance, A star expands 77 nodes instead of 115, but the route costs 4,119.6 instead of 3,970.3. Faster but no longer optimal, because the heuristic overestimates. With h equal to 0 it is exactly UCS.

**3:00, preset 6, unreachable goal (Ishaan).** *Press 6.*
> Preset six: the goal is cut off by obstacles and sparse links. All four algorithms expand the same 34 nodes, exhaust the reachable region, and report no route.

**3:20, code and CLI (Gurkirat).** *Switch to the terminal; run the CLI command, then `vim +57 search.py` (guide, section 5).*
> The same universe from the command line gives the same numbers: 105, 11, 56 and 171 expansions. And this is the code. UCS, Greedy and A star are one best-first loop; only the priority on these three lines changes: g, h, or g plus h. The closed set here makes it graph search, so a body is expanded once. BFS is a separate queue loop. That is our project. Thank you.

---

## Likely questions (practice answers; one or two sentences each)

- **Why is h admissible?** Every link costs distance times hazard, and hazard is at least 1, so a route can never cost less than its straight-line length; by the triangle inequality, the straight line is a lower bound.
- **Is it consistent?** Yes: h(n) is at most cost(n, n') plus h(n'), because the straight-line distance obeys the triangle inequality and link cost is at least link length. That is why a closed body is never reopened.
- **What does the closed set do?** Each body is expanded at most once (graph search). `heapq` has no decrease-key, so we push duplicates and skip stale entries when popped (search.py lines 88 to 89).
- **Why does Greedy fail?** Its priority is only h. It ignores the cost so far and the hazard, so it commits to costly links. In the code, a node's first discovery wins (lines 103 to 105).
- **Why does A*'s saving shrink as hazard grows?** The optimal cost goes from about 1.6 to about 7.3 times the straight line, so h is a weaker estimate and more nodes look promising (f = g + h stays below the optimal cost).
- **How is hazard generated?** Own random stream per seed, so changing hazard changes only link costs. Uniform: decimal from 1 to max (1 dp). Exponential: 1 + Exp(mean 2). Heavy: 1 + Pareto(1.5). All capped at hazard max.
- **Why is BFS not optimal?** It minimises the number of links, not the cost.
- **Why 30 seeds and t intervals?** 30 is a small sample, so we use Student's t instead of the normal approximation. Maps are shared across algorithms (paired design).
- **Why can A* with h = 2d be suboptimal?** It can overestimate, so it may close the goal through a worse path before a cheaper one is explored. Our case: 4,119.6 vs 3,970.3, 77 vs 115 nodes.
- **Time complexity? (background, not from the course material)** With a binary heap, roughly O(E log V) for UCS and A*; BFS is O(V + E).
- **What would you do next?** A hazard-aware admissible heuristic (untested idea), more start/goal pairs per seed.
