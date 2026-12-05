"""Parameter ranges for the UI. The single place to edit when a parameter's range or default changes.

Defaults for generator arguments are NOT repeated here: registry.py reads them from the
signature of universe.generate_universe so they cannot drift.
"""
DISTANCE_BANDS = ("any", "near", "mid", "far")
DEFAULT_DISTANCE = "far"          # main.py's default

# name -> range metadata. `default` is filled in from generate_universe() when it has one.
RANGES = {
    "n":             dict(label="Bodies (n)", type="int",   min=50, max=5000, step=1, default=300),
    "seed":          dict(label="Seed",       type="int",   min=0, max=2**31 - 1, step=1, default=0,
                          randomize=True),
    "k_min":         dict(label="k min",      type="int",   min=1, max=12, step=1),
    "k_max":         dict(label="k max",      type="int",   min=1, max=12, step=1),
    # type "choice": options are filled in by registry.py (here: from universe.HAZARD_MODES)
    "hazard":        dict(label="Hazard",     type="choice", options_from="hazard_modes"),
    "hazard_max":    dict(label="Hazard max", type="float", min=1.0, max=10.0, step=0.5),
    "obstacle_frac": dict(label="Obstacles",  type="float", min=0.0, max=0.95, step=0.05),
}
