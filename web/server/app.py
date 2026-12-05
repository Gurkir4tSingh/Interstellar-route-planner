"""Thin FastAPI layer over the course project's own modules (search.py, universe.py, experiments.py)."""
import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
WEB = os.path.join(ROOT, "web")
for _p in (ROOT, WEB):          # ROOT: search/universe/experiments;  WEB: the `server` package
    if _p not in sys.path:
        sys.path.insert(0, _p)

from fastapi import FastAPI, HTTPException  # noqa: E402
from fastapi.staticfiles import StaticFiles  # noqa: E402
from pydantic import BaseModel, Field  # noqa: E402

import experiments  # noqa: E402
from universe import HAZARD_MODES  # noqa: E402
from server import registry, results, runner, universes  # noqa: E402
from server.params import DISTANCE_BANDS  # noqa: E402

app = FastAPI(title="Interstellar Route Planner API")
D = registry.universe_defaults()


class UniverseParams(BaseModel):
    n: int = Field(300, ge=2, le=5000)
    seed: int = Field(0, ge=0)
    k_min: int = Field(D["k_min"], ge=1, le=50)
    k_max: int = Field(D["k_max"], ge=1, le=50)
    hazard: str = D["hazard"]
    obstacle_frac: float = Field(D["obstacle_frac"], ge=0.0, le=1.0)
    hazard_max: float = Field(D["hazard_max"], ge=1.0, le=10.0)


class RunRequest(BaseModel):
    universe: UniverseParams
    start: int | None = None
    goal: int | None = None
    distance: str = "far"
    algorithms: list[str]
    trace: bool = True


def _universe(p: UniverseParams):
    if p.hazard not in HAZARD_MODES:
        raise HTTPException(422, f"unknown hazard mode: {p.hazard}")
    if p.k_min > p.k_max:
        raise HTTPException(422, "k_min must be <= k_max")
    return universes.build(p.model_dump())


@app.get("/api/meta")
def api_meta():
    return registry.meta()


@app.get("/api/experiments")
def api_experiments():
    return dict(
        conditions=[dict(experiment=e, condition=c, params=p, algos=a)
                    for e, c, p, a in experiments.conditions()],
        seeds=len(experiments.SEEDS), timing_repeats=experiments.TIMING_REPEATS,
        base=experiments.BASE,
        fields=["experiment", "condition", "seed", "n", "algo", "found", "cost", "hops", "expanded",
                "generated", "max_frontier", "time_ms", "optimal_cost", "straight_dist", "solvable"])


@app.post("/api/universe")
def api_universe(p: UniverseParams):
    return universes.serialize(_universe(p))


@app.post("/api/run")
def api_run(req: RunRequest):
    U = _universe(req.universe)
    if req.distance not in DISTANCE_BANDS:
        raise HTTPException(422, f"unknown distance band: {req.distance}")
    try:
        return runner.run(U, req.algorithms, req.start, req.goal, req.distance, req.trace)
    except runner.BadRequest as e:
        raise HTTPException(422, str(e))


@app.get("/api/results")
def api_results():
    return results.listing()


@app.get("/api/results/{name}")
def api_result(name: str):
    data = results.load(name)
    if data is None:
        raise HTTPException(404, "no such results file")
    return data


# `npm run serve`: serve the built frontend from the same port
DIST = os.path.join(ROOT, "web", "dist")
if os.path.isdir(DIST):
    app.mount("/", StaticFiles(directory=DIST, html=True), name="site")
