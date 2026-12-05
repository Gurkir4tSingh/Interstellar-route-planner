"""Builds /api/meta from the Python source of truth, so new algorithms/modes appear in the UI untouched."""
import inspect

from search import ALGOS, ALGO_LABEL
from universe import HAZARD_MODES, generate_universe

from . import params


def universe_defaults() -> dict:
    sig = inspect.signature(generate_universe)
    return {k: v.default for k, v in sig.parameters.items() if v.default is not inspect.Parameter.empty}


def meta() -> dict:
    defaults = universe_defaults()
    p = {}
    for name, spec in params.RANGES.items():
        spec = dict(spec)
        if name in defaults:
            spec["default"] = defaults[name]
        if spec.get("options_from") == "hazard_modes":
            spec = {k: v for k, v in spec.items() if k != "options_from"}
            spec["options"] = list(HAZARD_MODES)
        p[name] = spec
    return dict(
        algorithms=[dict(id=a, label=lab, core=a in ALGOS) for a, lab in ALGO_LABEL.items()],
        default_algorithms=list(ALGOS),
        hazard_modes=list(HAZARD_MODES),
        distance_bands=list(params.DISTANCE_BANDS),
        default_distance=params.DEFAULT_DISTANCE,
        universe_defaults={k: defaults[k] for k in ("k_min", "k_max", "hazard", "hazard_max", "obstacle_frac")},
        params=p,
    )
