"""
What a normal monthly electricity use looks like for Indian homes, for the bill check.

Uses Prayas (Energy Group)'s eMARC whole-home meters (Maharashtra and Uttar Pradesh, 2018-2020).
For each home, each month with at least 20 days of readings is scaled to a full month. Each home's
median month per season is then one data point, so homes with many months don't count more. The
output is percentiles only (no household's data), written to models/household_norms.json.

Data: Prayas (Energy Group), eMARC processed data, Harvard Dataverse (about: https://prayaspune.org/peg/about-emarc)
The raw files stay in data/ (gitignored); they are never committed or shared.

Run from the repo folder:
    python ml/india/build_household_norms.py
"""
import json
import os
import sys

import numpy as np
import pandas as pd

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
RAW = os.path.join(ROOT, "data", "raw", "emarc", "eMAR daily consumption.csv")
OUT = os.path.join(ROOT, "models", "household_norms.json")
MIN_DAYS = 20
PCTS = [10, 25, 50, 75, 90]
SEASON = {12: "winter", 1: "winter", 2: "winter", 3: "summer", 4: "summer", 5: "summer", 6: "summer",
          7: "monsoon", 8: "monsoon", 9: "monsoon", 10: "monsoon", 11: "winter"}
TYPES = {"Basic": "basic", "Water Heaters but no AC": "water_heater", "With Air Conditioners": "ac"}
LABELS = {"basic": "Homes without AC or geyser", "water_heater": "Homes with a geyser, no AC", "ac": "Homes with AC"}


def main():
    if not os.path.exists(RAW):
        sys.exit(f"Missing {RAW}\nPut the eMARC files in data/raw/emarc/.")
    d = pd.read_csv(RAW, encoding="utf-8-sig")
    d = d[d["Deployment type"] == "Mainline"].copy()             # whole-home meters, not single appliances
    d["date"] = pd.to_datetime(d["Date"], format="%m/%d/%Y")
    d["kwh"] = d["Daily consumption (kWh)"]
    d = d[(d["kwh"] > 0) & (d["kwh"] < 60)]                       # drop meter-off days and impossible values
    d["ym"] = d["date"].dt.to_period("M")
    m = (d.groupby(["household_id", "Household type", "Region", "ym"])
           .agg(n=("kwh", "size"), mean=("kwh", "mean")).reset_index())
    m = m[m["n"] >= MIN_DAYS]
    m["kwh_month"] = m["mean"] * 30.4                             # every month on the same 30.4-day footing
    m["season"] = m["ym"].dt.month.map(SEASON)
    m["type"] = m["Household type"].map(TYPES)
    per_home = m.groupby(["type", "season", "household_id"])["kwh_month"].median().reset_index()

    out = {"source": "Prayas (Energy Group), eMARC whole-home meters, Maharashtra and Uttar Pradesh, 2018-2020",
           "source_url": "https://prayaspune.org/peg/about-emarc",
           "unit": "kWh per month (30.4 days)",
           "season_of_month": {str(k): v for k, v in SEASON.items()},
           "homes": int(m["household_id"].nunique()), "home_months": int(len(m)),
           "regions": sorted(m["Region"].unique().tolist()),
           "types": {}}
    for t, g in per_home.groupby("type"):
        seasons = {}
        for s, x in g.groupby("season"):
            v = np.percentile(x["kwh_month"], PCTS)
            seasons[s] = {f"p{p}": round(float(a), 1) for p, a in zip(PCTS, v)}
            seasons[s]["homes"] = int(len(x))
        out["types"][t] = {"label": LABELS[t], "seasons": seasons}
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w") as fh:
        json.dump(out, fh, indent=2)
    for t, v in out["types"].items():
        print(t, {s: (x["p50"], x["homes"]) for s, x in v["seasons"].items()})
    print(f"{out['homes']} homes, {out['home_months']} home-months -> {OUT}")


if __name__ == "__main__":
    main()
