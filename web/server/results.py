"""Serves whatever is in results/ so re-running experiments.py / analyze.py updates the site."""
import csv
import json
import os

RESULTS_DIR = os.path.join(os.path.dirname(__file__), "..", "..", "results")
KINDS = {".json": "json", ".csv": "csv"}


def listing() -> list:
    out = []
    if os.path.isdir(RESULTS_DIR):
        for name in sorted(os.listdir(RESULTS_DIR)):
            kind = KINDS.get(os.path.splitext(name)[1].lower())
            if kind:
                st = os.stat(os.path.join(RESULTS_DIR, name))
                out.append(dict(name=name, kind=kind, size=st.st_size, mtime=st.st_mtime))
    return out


def load(name: str):
    """name must match a listed file exactly (whitelist: no path traversal)."""
    entry = next((e for e in listing() if e["name"] == name), None)
    if entry is None:
        return None
    with open(os.path.join(RESULTS_DIR, name), newline="", encoding="utf-8") as f:
        if entry["kind"] == "json":
            return json.load(f)
        return list(csv.DictReader(f))
