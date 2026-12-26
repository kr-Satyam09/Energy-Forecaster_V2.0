"""
"Is my bill normal?" Compares one electricity bill with real buildings like it.

- Homes: Indian homes measured by Prayas' eMARC meters (models/household_norms.json), by type
  (no AC or geyser / geyser / AC) and season.
- Other buildings: the model's typical yearly use per m2 for the building type (BDG2).
- Optional: a saved appliance plan, to see how much of the bill the appliances explain.

Everything is worked out per day, so bills of any length (one or two months) compare fairly.
"""
from __future__ import annotations

import calendar
import datetime as dt
import json

DAYS_PER_MONTH = 30.4
PCTS = (10, 25, 50, 75, 90)


class Norms:
    def __init__(self, path: str):
        with open(path) as fh:                         # plain JSON, safe to load
            self.data = json.load(fh)
        self.season_of_month = {int(k): v for k, v in self.data["season_of_month"].items()}

    def per_day(self, home_type: str, start: dt.date, days: int) -> dict:
        """Percentiles of kWh per day for this kind of home, weighted by the seasons the bill covers."""
        seasons = self.data["types"][home_type]["seasons"]
        weights: dict[str, int] = {}
        for i in range(days):
            s = self.season_of_month[(start + dt.timedelta(days=i)).month]
            weights[s] = weights.get(s, 0) + 1
        out = {f"p{p}": sum(seasons[s][f"p{p}"] * w for s, w in weights.items()) / days / DAYS_PER_MONTH for p in PCTS}
        out["homes"] = min(seasons[s]["homes"] for s in weights)
        out["seasons"] = sorted(weights, key=lambda s: -weights[s])
        return out


def position(value: float, q: dict) -> float:
    """Roughly where value sits among similar buildings, 0-100, by straight lines between percentiles."""
    pts = [(p, q[f"p{p}"]) for p in PCTS]
    if value <= pts[0][1]:
        return max(0.0, pts[0][0] * value / pts[0][1]) if pts[0][1] > 0 else 0.0
    for (p0, v0), (p1, v1) in zip(pts, pts[1:]):
        if value <= v1:
            return p0 + (p1 - p0) * (value - v0) / (v1 - v0) if v1 > v0 else p1
    return min(99.0, 90 + 10 * (value - pts[-1][1]) / max(pts[-1][1] - pts[-2][1], 1e-9))


# What a bill can plausibly say. Outside these, the units or dates are probably wrong (a misread
# photo, a typo, the wrong file), so the result says so instead of cheering a "low bill".
HOME_MIN_PER_DAY, HOME_MAX_PER_DAY = 0.5, 60.0      # a fridge alone uses about 1 unit a day
EUI_RANGE = (10.0, 2000.0)                           # kWh per m2 a year, the same limits as the model's data


def plausibility(per_day: float, home: bool, floor_area_m2: float | None = None) -> list[str]:
    if home:
        if per_day < HOME_MIN_PER_DAY:
            return [f"That is only {per_day:.2f} units a day. Even a fridge alone uses about 1 unit a day, "
                    "so check the units and the dates on the bill (unless the home was empty)."]
        if per_day > HOME_MAX_PER_DAY:
            return [f"That is about {per_day:,.0f} units a day, a lot for one home. Check the units and the dates on the bill."]
        return []
    yearly = per_day * 365 / floor_area_m2
    if not EUI_RANGE[0] <= yearly <= EUI_RANGE[1]:
        return [f"That works out to {yearly:,.0f} kWh per m² a year, which is unusual for buildings in our data "
                f"({EUI_RANGE[0]:.0f}–{EUI_RANGE[1]:.0f}). Check the units, the dates and the floor area."]
    return []


def verdict(pos: float) -> str:
    if pos < 25:
        return "low"
    if pos <= 75:
        return "normal"
    if pos <= 90:
        return "a_bit_high"
    return "high"


def plan_units(plan_result: dict, start: dt.date, days: int) -> float:
    """An appliance plan's units for the bill's days: each month's units spread evenly over its days."""
    months = {m["month"]: m["kwh"] for m in plan_result.get("months", [])}
    total = 0.0
    for i in range(days):
        d = start + dt.timedelta(days=i)
        total += months.get(d.month, 0.0) / calendar.monthrange(d.year, d.month)[1]
    return total


def reasons(gap_share: float | None, breakdown: list[dict], seasons: list[str], home: bool, high: bool = False) -> list[str]:
    """Plain-language likely causes, most likely first. gap_share: (bill - plan) / bill."""
    out = []
    kinds = {b.get("kind") for b in breakdown}
    if gap_share is not None and gap_share > 0.15:
        out.append("Check whether the bill says “average” or “estimated”. Then nobody read the meter, and the next bill corrects it.")
        if "ac" in kinds:
            out.append("The AC probably runs longer, or works harder, than in your list. Try more hours a day or the “Very hot” summer setting.")
        if "geyser" in kinds:
            out.append("A geyser left switched on all day uses much more than one switched on only before baths.")
        if "fridge" in kinds:
            out.append("An old fridge, or one with a worn door seal, can use twice its label’s units.")
        out.append("Something may be missing from the list: a water pump, room heater, iron, cooler or a second fridge.")
    elif gap_share is not None and gap_share < -0.15:
        out.append("You probably use some appliances less than the list says: fewer hours, or not every day.")
        out.append("If the house was empty for part of the bill period, that also lowers the units.")
    elif gap_share is None:
        if high:
            out.append("Check whether the bill says “average” or “estimated”. Then nobody read the meter, and the next bill corrects it.")
        if home and "summer" in seasons[:1]:
            out.append("In summer, ACs and coolers are usually the biggest part of a home’s bill.")
        if home and "winter" in seasons[:1]:
            out.append("In winter, geysers, room heaters and water pumps are usually the biggest part of a home’s bill.")
        out.append("For the exact reasons, add your appliances in the appliance planner and check the bill against them.")
    return out
