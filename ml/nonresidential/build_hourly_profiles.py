"""
Typical hour-by-hour shape of a day's electricity, by building category.

For every building and every complete day (24 readings), each hour's share of that
day's total is computed. Shares are averaged per building (weekdays and weekends
separately), then the median building is taken per category, with the 25th-75th
percentile across buildings as a band. Timestamps in BDG2 are local time.

Output: models/hourly_profiles.json (small, plain JSON, committed with the model).
Run from VS Code with the play button after the BDG2 files are in data/raw/bdg2.
"""
import json
import os
import sys

import numpy as np
import pandas as pd

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, REPO)
from ml.nonresidential import prepare as P  # noqa: E402

RAW = os.path.join(REPO, "data", "raw", "bdg2")
OUT = os.path.join(REPO, "models", "hourly_profiles.json")


def main(raw=RAW, out=OUT):
    meta = pd.read_csv(os.path.join(raw, "metadata", "metadata.csv"))
    meta["category"] = meta["primaryspaceusage"].map(P.CATEGORY_MAP)
    keep = set(meta.loc[meta["category"].notna(), "building_id"])
    path = os.path.join(raw, "meters", "cleaned", "electricity_cleaned.csv")
    cols = [c for c in pd.read_csv(path, nrows=0).columns if c == "timestamp" or c in keep]
    h = pd.read_csv(path, usecols=cols, parse_dates=["timestamp"], dtype={c: "float32" for c in cols if c != "timestamp"})
    h = h.set_index("timestamp")
    long = h.assign(date=h.index.normalize(), hour=h.index.hour).reset_index(drop=True).melt(id_vars=["date", "hour"], var_name="building_id", value_name="kwh").dropna()
    long = long[long["kwh"] >= 0]
    day = long.groupby(["building_id", "date"])["kwh"].agg(["sum", "size"])
    full = day[(day["size"] == 24) & (day["sum"] > 0)].reset_index()
    long = long.merge(full[["building_id", "date", "sum"]], on=["building_id", "date"])
    long["share"] = long["kwh"] / long["sum"]
    long["daytype"] = np.where(long["date"].dt.dayofweek >= 5, "weekend", "weekday")
    per_b = long.groupby(["building_id", "daytype", "hour"])["share"].mean().reset_index()
    per_b = per_b.merge(meta[["building_id", "category"]], on="building_id")

    result = {"note": "Share of a day's electricity used in each hour (local time), median building per category.",
              "categories": {}}
    for (cat, dt_), g in per_b.groupby(["category", "daytype"]):
        q = g.groupby("hour")["share"].quantile([0.25, 0.5, 0.75]).unstack()
        mid = q[0.5] / q[0.5].sum()
        result["categories"].setdefault(cat, {})[dt_] = {
            "share": [round(float(v), 5) for v in mid],
            "p25": [round(float(v), 5) for v in q[0.25] / q[0.5].sum()],
            "p75": [round(float(v), 5) for v in q[0.75] / q[0.5].sum()],
            "buildings": int(g["building_id"].nunique()),
        }
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w") as f:
        json.dump(result, f)
    for cat, v in result["categories"].items():
        wd = np.array(v["weekday"]["share"])
        print(f"{cat:24s} weekday peak {int(wd.argmax()):02d}:00 ({wd.max():.1%} of the day), "
              f"night 0-5h {wd[:6].sum():.0%}, buildings {v['weekday']['buildings']}")
    print("saved", out, f"({os.path.getsize(out) / 1e3:.0f} KB)")


if __name__ == "__main__":
    main()
