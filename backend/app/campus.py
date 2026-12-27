"""
Students present: how a college, school or hostel's daily electricity changes with the share of its
usual students on site. Learned from the IIIT-Delhi campus (I-BLEND, 2014-2017; see
ml/campus/analyse_campus.py and docs/campus.md). The file holds only the fitted curves and presets.

The forecast is multiplied by curve(students on the forecast days) / curve(students when the bill or
readings were taken), so a bill from a full term predicts less for the holidays, and the other way round.
On the campus's own test period this cut the daily error from 14.5% to 10.2% (with each day's real
presence known; in the app it is the person's estimate).
"""
import json

import numpy as np

# which curve each building type follows (other types are not changed)
GROUP = {"Education": "academic", "Lodging & dormitory": "hostel"}


class CampusFactors:
    def __init__(self, path: str):
        d = json.load(open(path))
        self.version = d["version"]
        self.grid = np.array(d["grid"], dtype=float)
        self.curves = {k: np.array(v, dtype=float) for k, v in d["curves"].items()}
        self.presets = d["presets"]

    def curve(self, group: str, pct: float) -> float:
        return float(np.interp(min(max(pct / 100, self.grid[0]), self.grid[-1]), self.grid, self.curves[group]))

    def factor(self, category: str, pct: float, ref_pct: float = 100) -> float:
        g = GROUP[category]
        return self.curve(g, pct) / self.curve(g, ref_pct)

    def meta(self) -> dict:
        return {"categories": GROUP, "version": self.version,
                "presets": {c: self.presets[g] for c, g in GROUP.items()}}


def apply(result: dict, factor: float, pct: int, ref_pct: int) -> dict:
    """Scale a forecast's days and totals by the students-present factor."""
    for d in result["days"]:
        for k in ("kwh", "low", "high"):
            d[k] = round(d[k] * factor, 1)
    for k in ("total_kwh", "total_low", "total_high"):
        result[k] = round(result[k] * factor, 1)
    result["students"] = {"pct": pct, "ref_pct": ref_pct, "factor": round(factor, 3)}
    return result
