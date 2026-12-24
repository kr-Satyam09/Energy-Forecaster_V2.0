"""
How a home's day is shaped, hour by hour, from eMARC's 15-minute load blocks (whole-home meters).

For each home and each complete day (all 96 blocks), the share of the day's use in each hour is
taken. Each home's median share per hour (weekdays and weekends apart) then counts once, so homes
with long records don't dominate. Output: the mean share and the 25th to 75th percentile band,
per home type. Only these percentages are kept (no household's data).

Run from the repo folder:  python ml/homes/build_home_hourly.py
Writes models/home_hourly.json (committed: aggregate shares only).
"""
import json
import os

import numpy as np
import pandas as pd

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
RAW = os.path.join(ROOT, "data", "raw", "emarc")
OUT = os.path.join(ROOT, "models", "home_hourly.json")
TYPES = {"Basic": "basic", "Water Heaters but no AC": "water_heater", "With Air Conditioners": "ac"}


def main():
    info = pd.read_excel(os.path.join(RAW, "Household-Deployment basic info.xlsx"))
    main_ids = info[info["Deployment type"] == "Mainline"].set_index("deployment_id")
    parts = []
    for c in pd.read_csv(os.path.join(RAW, "eMARC load blocks.csv"), encoding="utf-8-sig", chunksize=2_000_000):
        c = c[c["deployment_id"].isin(main_ids.index)]
        parts.append(c)
    d = pd.concat(parts)
    d["date"] = pd.to_datetime(d["date"], format="%m/%d/%Y")
    d["hour"] = (d["block"] - 1) // 4                              # blocks 1-96 -> hours 0-23
    full = d.groupby(["deployment_id", "date"])["block"].transform("count") == 96
    d = d[full & (d["Load (kW)"] >= 0)]
    h = d.groupby(["deployment_id", "date", "hour"])["Load (kW)"].mean().unstack("hour")   # kW = kWh per hour
    tot = h.sum(axis=1)
    h = h[tot > 0.2].div(tot[tot > 0.2], axis=0)
    h = h.reset_index()
    h["weekend"] = h["date"].dt.dayofweek >= 5
    h["type"] = h["deployment_id"].map(main_ids["Household type"]).map(TYPES)
    per_home = h.groupby(["type", "deployment_id", "weekend"])[list(range(24))].median()

    out = {"note": "Share of a home's daily use in each hour (0 = midnight to 1 am), from eMARC whole-home "
                   "meters (Prayas Energy Group), Maharashtra and Uttar Pradesh, 2018-2020. Mean of each "
                   "home's median day; p25/p75: middle half of homes.", "types": {}}
    for t, g in per_home.groupby(level="type"):
        out["types"][t] = {}
        for we, x in g.groupby(level="weekend"):
            share = x.mean().to_numpy()
            share = share / share.sum()
            out["types"][t]["weekend" if we else "weekday"] = {
                "share": np.round(share, 5).tolist(),
                "p25": np.round(x.quantile(.25).to_numpy(), 5).tolist(),
                "p75": np.round(x.quantile(.75).to_numpy(), 5).tolist(),
                "buildings": int(len(x)),
            }
    json.dump(out, open(OUT, "w"), indent=1)
    for t, v in out["types"].items():
        s = np.array(v["weekday"]["share"])
        print(f"{t:13s} {v['weekday']['buildings']:3d} homes; busiest hour {int(s.argmax())}:00, "
              f"midnight-6am {s[:6].sum() * 100:.0f}% of the day")


if __name__ == "__main__":
    main()
