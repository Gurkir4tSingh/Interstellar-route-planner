<!--
  ALL presentation copy lives here. Edit freely; no code changes needed.
  Format: see src/core/content.ts.   {{tokens}} pull real numbers (src/core/tokens.ts).
  {{scene.*}} tokens are filled by the animated scene itself (live geometry).
  Sections follow the grading rubric, top to bottom. Result sections are generated, one per experiment in
  results/summary.json: add a block with id "result-<experiment>" to give a new experiment its own copy.
-->

<!-- section: title -->
# INTERSTELLAR ROUTE PLANNER
kicker: SOFE 3720 · INTRODUCTION TO ARTIFICIAL INTELLIGENCE

Uniform-cost search, greedy best-first, A* and breadth-first search, compared on randomly generated 3D universes.

Group 7:

- Gurkirat Singh
- Ishaan Chaudari
- Nicholas Schinkel
- Ryan Sakrani

stat: UNIVERSES PER CONDITION | {{experiments.seeds}}
stat: DISTINCT CONDITIONS | {{experiments.conditions.length}}

<!-- section: problem -->
# PROBLEM DEFINITION & FORMULATION
kicker: 1 / PROBLEM

A universe is a graph of celestial bodies placed at random in a 3D cube. Each body links to its nearest neighbours. A route is a chain of links from a start body to a goal body.

- **State:** the body the ship is at.
- **Actions:** fly along a link to a neighbouring body.
- **Cost:** distance × hazard, where hazard is a decimal from 1 to 10 (one decimal place).
- **Goal test:** the ship is at the goal body.
- **Obstacles:** a fraction of bodies are removed, with their links.

The environment is deterministic, fully observable, static, discrete, known and has a single agent.

<!-- beat: scatter -->
Celestial bodies, placed uniformly at random in a cube.
<!-- beat: assemble -->
Every body is a state. The seed fixes the universe, so every algorithm sees the identical graph.
<!-- beat: edges -->
Each body links to its k nearest neighbours: those links are the actions.
<!-- beat: obstacles -->
Obstacles (dashed, crossed) are removed from the graph together with their links.
<!-- beat: edge-cost -->
One real link on the optimal route: distance {{scene.dist}} × hazard {{scene.hazard}} = cost {{scene.cost}}.
<!-- beat: formulation -->
Path cost is the sum of link costs. The optimal route here costs {{run.greedy-trap-260.ucs.cost:,1}}.

<!-- section: heuristic -->
# HEURISTIC DESIGN
kicker: 2 / ALGORITHMS & HEURISTIC

The heuristic h(n) is the straight-line 3D distance from body n to the goal.

It is admissible: every link costs distance × hazard with hazard between 1 and 10, so no route can be cheaper than the straight line. It is also consistent: h(n) ≤ cost(n, n') + h(n'), the triangle inequality.

These properties are checked against an independent graph library in the test suite.

<!-- beat: goal -->
The goal body. h(n) is measured from every body to here.
<!-- beat: node -->
Take one body n on the optimal route.
<!-- beat: h-line -->
h(n) is the straight line to the goal: {{scene.h}}.
<!-- beat: h-star -->
The real cheapest remaining route costs h*(n) = {{scene.hstar}}. The heuristic never overestimates: {{scene.h}} ≤ {{scene.hstar}}.
<!-- beat: consistency -->
Consistency on a real link: h(n) = {{scene.h}} ≤ cost {{scene.c}} + h(n') = {{scene.h1}}.

<!-- section: algorithms -->
# FOUR ALGORITHMS, ONE UNIVERSE
kicker: 2 / ALGORITHMS & HEURISTIC

All four are our own Python code, graph search with a closed set. They differ only in how they order the frontier.

- **UCS:** lowest cost so far, g.
- **Greedy best-first:** lowest estimate to the goal, h.
- **A\*:** lowest g + h.
- **BFS:** fewest hops, ignoring costs.

<!-- beat: start -->
Same universe, same start and goal, one expansion per tick for every algorithm.
<!-- beat: greedy -->
Greedy dives straight at the goal and finishes first, after {{run.p100-11894.greedy.expanded:d}} expansions, at {{run.p100-11894.greedy.cost_ratio:x2}} the optimal cost.
<!-- beat: astar -->
A* keeps the optimal cost with {{run.p100-11894.astar.expanded:d}} expansions against {{run.p100-11894.ucs.expanded:d}} for UCS.
<!-- beat: end -->
UCS expands in widening rings. BFS found {{run.p100-11894.bfs.cost_ratio:x2}} the optimal cost: fewest hops is not cheapest.

<!-- section: methodology -->
# EXPERIMENTAL METHODOLOGY
kicker: 3 / METHOD

One factor is varied at a time around a base condition. Every algorithm runs on the identical graph, start and goal. {{experiments.seeds}} seeds per condition.

Runtime is the best of {{experiments.timing_repeats}} repeats, to damp Python timing noise.

Metrics per run: found, path cost, hops, nodes expanded, nodes generated, peak frontier, runtime. Cost is also compared with the UCS optimum.

<!-- beat: table -->
The conditions below are read from experiments.py, so a new experiment appears here when it is added there.

<!-- section: result-size -->
# SIZE: 50 TO 5000 BODIES
kicker: 4 / RESULTS

Search effort grows with the map for UCS and BFS. A* stays near {{summary.size.5000.astar.mean_expanded_pct_of_ucs:p0}} of UCS and Greedy barely grows.

stat: A* % OF UCS AT 5000 | {{summary.size.5000.astar.mean_expanded_pct_of_ucs:p0}}
stat: GREEDY % OF UCS AT 5000 | {{summary.size.5000.greedy.mean_expanded_pct_of_ucs:p1}}
stat: GREEDY COST VS OPTIMAL | {{summary.size.5000.greedy.mean_cost_ratio:x2}}

<!-- section: result-density -->
# DENSITY: LINKS PER BODY
kicker: 4 / RESULTS

With k = 2 most universes fall apart into islands: only {{summary.density.k=2.ucs.solvable_rate:P0}} of the instances have a route at all. A* saves the most when links are plentiful.

stat: SOLVABLE AT k=2 | {{summary.density.k=2.ucs.solvable_rate:P0}}
stat: A* % OF UCS AT k=2 | {{summary.density.k=2.astar.mean_expanded_pct_of_ucs:p0}}
stat: A* % OF UCS AT k=6 | {{summary.density.k=6.astar.mean_expanded_pct_of_ucs:p0}}

<!-- section: result-hazard -->
# HAZARD DISTRIBUTION
kicker: 4 / RESULTS

Hazard multiplies every link cost: constant, uniform, exponential, or heavy-tailed. Heavy tails mean rare, very dangerous links.

stat: A* % OF UCS, CONSTANT | {{summary.hazard.constant.astar.mean_expanded_pct_of_ucs:p0}}
stat: A* % OF UCS, HEAVY | {{summary.hazard.heavy.astar.mean_expanded_pct_of_ucs:p0}}
stat: GREEDY COST VS OPTIMAL, HEAVY | {{summary.hazard.heavy.greedy.mean_cost_ratio:x2}}

<!-- section: result-hazard_range -->
# HAZARD RANGE: 1 TO MAX
kicker: 4 / RESULTS

The hazard multiplier is a decimal drawn uniformly from 1 to max. Max = 1 means no hazard at all; max = 10 is the default. The same universes are used for every max, so only the link costs change.

stat: A* % OF UCS, MAX 1 | {{summary.hazard_range.max=1.astar.mean_expanded_pct_of_ucs:p0}}
stat: A* % OF UCS, MAX 10 | {{summary.hazard_range.max=10.astar.mean_expanded_pct_of_ucs:p0}}
stat: GREEDY COST VS OPTIMAL, MAX 10 | {{summary.hazard_range.max=10.greedy.mean_cost_ratio:x2}}

<!-- section: result-size_x_hazard -->
# COMBINED SWEEP: SIZE x HAZARD
kicker: 4 / RESULTS

Map size and hazard varied together. The A* saving from a larger map is small next to the effect of hazard.

stat: A* % OF UCS, n=1000, CONSTANT | {{summary.size_x_hazard.n=1000|constant.astar.mean_expanded_pct_of_ucs:p0}}
stat: A* % OF UCS, n=1000, UNIFORM | {{summary.size_x_hazard.n=1000|uniform.astar.mean_expanded_pct_of_ucs:p0}}
stat: A* % OF UCS, n=1000, HEAVY | {{summary.size_x_hazard.n=1000|heavy.astar.mean_expanded_pct_of_ucs:p0}}

<!-- section: result-density_x_obstacles -->
# COMBINED SWEEP: DENSITY x OBSTACLES
kicker: 4 / RESULTS

Links per body and obstacles varied together. Sparse maps with many obstacles often have no route at all.

stat: SOLVABLE, k=3, 30% OBSTACLES | {{summary.density_x_obstacles.k=3|30%.ucs.solvable_rate:P0}}
stat: A* % OF UCS, k=6, 0% | {{summary.density_x_obstacles.k=6|0%.astar.mean_expanded_pct_of_ucs:p0}}
stat: A* % OF UCS, k=6, 30% | {{summary.density_x_obstacles.k=6|30%.astar.mean_expanded_pct_of_ucs:p0}}

<!-- section: result-heuristic_hazard -->
# HEURISTIC x HAZARD RANGE
kicker: 4 / RESULTS

The same heuristic experiment at hazard 1 to 10 and at hazard 1 to 2. When hazard is small, the 2d heuristic overestimates more often and can cost more.

stat: 2d COST VS OPTIMAL, MAX 10 | {{summary.heuristic_hazard.max=10.astar_w2.mean_cost_ratio:x3}}
stat: 2d COST VS OPTIMAL, MAX 2 | {{summary.heuristic_hazard.max=2.astar_w2.mean_cost_ratio:x3}}
stat: 2d WORST CASE, MAX 2 | {{summary.heuristic_hazard.max=2.astar_w2.max_cost_ratio:x3}}

<!-- section: result-heuristic_weight -->
# HEURISTIC WEIGHT: h = w x d
kicker: 4 / RESULTS

Scaling the straight-line distance by w = 1, 2, 3, 5. A larger w expands fewer nodes and, once it overestimates, can return a costlier route.

stat: w=5 % OF UCS, MAX 10 | {{summary.heuristic_weight.max=10.astar_w5.mean_expanded_pct_of_ucs:p0}}
stat: w=5 COST VS OPTIMAL, MAX 10 | {{summary.heuristic_weight.max=10.astar_w5.mean_cost_ratio:x3}}
stat: w=5 COST VS OPTIMAL, MAX 3 | {{summary.heuristic_weight.max=3.astar_w5.mean_cost_ratio:x3}}

<!-- section: result-obstacles -->
# OBSTACLE FRACTION
kicker: 4 / RESULTS

More obstacles break more routes. A*'s saving over UCS shrinks as obstacles grow.

stat: SOLVABLE AT 40% | {{summary.obstacles.40%.ucs.solvable_rate:P0}}
stat: A* % OF UCS AT 0% | {{summary.obstacles.0%.astar.mean_expanded_pct_of_ucs:p0}}
stat: A* % OF UCS AT 40% | {{summary.obstacles.40%.astar.mean_expanded_pct_of_ucs:p0}}

<!-- section: result-distance -->
# START-GOAL DISTANCE
kicker: 4 / RESULTS

Near, mid and far goals, by straight-line distance percentile from the start.

stat: A* % OF UCS, NEAR | {{summary.distance.near.astar.mean_expanded_pct_of_ucs:p0}}
stat: A* % OF UCS, FAR | {{summary.distance.far.astar.mean_expanded_pct_of_ucs:p0}}

<!-- section: result-heuristic -->
# HEURISTIC: h = 0, d, 2d
kicker: 4 / RESULTS

h = 0 turns A* into UCS. h = d is admissible. h = 2d overestimates, so it is inadmissible: it expands far fewer nodes but may return a costlier route.

stat: 2d % OF UCS, n=1000 | {{summary.heuristic.n=1000.astar_w2.mean_expanded_pct_of_ucs:p0}}
stat: 2d COST VS OPTIMAL, n=1000 | {{summary.heuristic.n=1000.astar_w2.mean_cost_ratio:x4}}
stat: 2d WORST CASE, n=1000 | {{summary.heuristic.n=1000.astar_w2.max_cost_ratio:x3}}

<!-- section: analysis-hazard -->
# WHY A* SAVES LESS WHEN HAZARD VARIES
kicker: 5 / ANALYSIS

With constant hazard, cost equals distance, so the straight-line heuristic is as tight as it can be and A* expands only {{summary.hazard.constant.astar.mean_expanded_pct_of_ucs:p0}} of UCS's nodes. When hazard varies, real costs exceed distance, h underestimates more, and A* loses guidance: {{summary.hazard.uniform.astar.mean_expanded_pct_of_ucs:p0}} for uniform hazard, {{summary.hazard.heavy.astar.mean_expanded_pct_of_ucs:p0}} for heavy.

<!-- section: analysis-greedy -->
# GREEDY: CHEAP, BUT BAD UNDER HEAVY TAILS
kicker: 5 / ANALYSIS

Greedy ignores the cost already paid, so it never sees a dangerous link coming. It expands only {{summary.hazard.heavy.greedy.mean_expanded_pct_of_ucs:p0}} of UCS's nodes, but under heavy-tailed hazard its route costs {{summary.hazard.heavy.greedy.mean_cost_ratio:x2}} the optimum on average and up to {{summary.hazard.heavy.greedy.max_cost_ratio:x2}}.

<!-- beat: trap -->
A typical heavy-hazard case (seed 440): Greedy pays {{run.heavy-hazard.greedy.cost_ratio:x2}}, A* {{run.heavy-hazard.astar.cost_ratio:x2}}. The worst we found (seed 206) pays {{run.heavy-hazard-worst.greedy.cost_ratio:x1}}, an outlier picked from 500 seeds.

<!-- section: analysis-inadmissible -->
# WHAT AN INADMISSIBLE HEURISTIC DOES
kicker: 5 / ANALYSIS

Doubling h makes it overestimate the remaining cost. A* trusts it and stops early. In our runs it returns an optimal route in {{summary.heuristic.n=1000.astar_w2.optimal_frac:P0}} of instances at n=1000 and is otherwise at most {{summary.heuristic.n=1000.astar_w2.max_cost_ratio:x3}} off, for {{summary.heuristic.n=1000.astar_w2.mean_expanded_pct_of_ucs:p0}} of UCS's expansions.

<!-- beat: demo -->
Seed 779 is chosen to make the gap visible: A* (2x h) is {{run.inadmissible-heuristic.astar_w2.cost_ratio:x3}} the optimal cost with {{run.inadmissible-heuristic.astar_w2.expanded:d}} expansions against {{run.inadmissible-heuristic.astar.expanded:d}}.

<!-- section: analysis-failures -->
# FAILURE CASES
kicker: 5 / ANALYSIS

Not every universe has a route. At k = 2 only {{summary.density.k=2.ucs.solvable_rate:P0}} of instances are solvable, and {{summary.obstacles.40%.ucs.solvable_rate:P0}} at 40% obstacles. In every condition we ran, all four algorithms found a route in exactly the same share of instances. When there is no route, each one exhausts the start's reachable region before reporting failure.

<!-- beat: unreachable -->
Every algorithm expands the same {{run.unreachable.ucs.expanded:d}} nodes, then reports no route.

<!-- section: conclusions -->
# CONCLUSIONS & LIMITATIONS
kicker: 6 / CONCLUSIONS

- A* with the straight-line heuristic is optimal and expands about {{summary.size.5000.astar.mean_expanded_pct_of_ucs:p0}} of UCS's nodes at 5000 bodies.
- Greedy is the cheapest to run and the least reliable: {{summary.hazard.heavy.greedy.mean_cost_ratio:x2}} the optimal cost under heavy-tailed hazard.
- BFS ignores costs and is {{summary.hazard.uniform.bfs.mean_cost_ratio:x2}} the optimum under uniform hazard.
- An inadmissible 2d heuristic trades a small cost penalty for a large saving in expansions.

Limitations:

- The universes are synthetic: uniform random bodies with nearest-neighbour links.
- {{experiments.seeds}} seeds per condition, one start-goal pair per seed.
- Runtimes are Python wall-clock times, so compare expansions, not milliseconds.

TODO: future work and any course-specific reflection prompts.
