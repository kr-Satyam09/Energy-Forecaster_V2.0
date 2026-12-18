"""
I-BLEND (IIIT-Delhi campus, 2013-2017) -> daily kWh per building, built the same way as the
BDG2 training data: hourly averages, a day counts only with at least 20 of 24 hours, and the
day's energy is scaled to 24 hours. Used only to TEST the model on Indian buildings.

Data: Rashid, Singh & Singh (2019), I-BLEND, figshare, https://doi.org/10.6084/m9.figshare.c.3893581.v1
Paper (floor areas): Scientific Data 6:190015, https://doi.org/10.1038/sdata.2019.15
The raw files stay in data/ (gitignored); they are never committed or shared.

Run from the repo folder:
    python ml/india/build_iblend_daily.py
"""
import os
import sys

import pandas as pd

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
RAW = os.path.join(ROOT, "data", "raw", "iblend", "energy_dataset", "all_buildings_power.csv")
OUT = os.path.join(ROOT, "data", "processed", "iblend_daily.parquet")
MIN_MINUTES_PER_HOUR, MIN_HOURS = 30, 20
FT2_TO_M2 = 0.09290304

# From the I-BLEND paper, Table 2 (total floor area in ft2). Categories are the model's own.
BUILDINGS = {
    "Academic":   {"columns": ["Academic"],                  "ft2": 61308, "category": "Education"},
    "Lecture":    {"columns": ["Lecture"],                   "ft2": 17548, "category": "Education"},
    "Library":    {"columns": ["Library"],                   "ft2": 26401, "category": "Education"},
    "Dining":     {"columns": ["Mess"],                      "ft2": 50191, "category": "Retail & food"},
    "Facilities": {"columns": ["Facilities"],                "ft2": 9769,  "category": "Office"},
    "Boys hostel":  {"columns": ["Boys_main", "Boys_backup"],   "ft2": 72745, "category": "Lodging & dormitory"},
    "Girls hostel": {"columns": ["Girls_main", "Girls_backup"], "ft2": 38126, "category": "Lodging & dormitory"},
}
YEAR_BUILT = 2012           # the paper: the campus "started in 2012 with newly constructed buildings"


def daily_kwh(power_w: pd.Series) -> pd.Series:
    """Minute power (W) -> daily kWh with the training data's coverage rule."""
    p = power_w.dropna()
    p = p[p >= 0]
    hourly = p.resample("1h").agg(["mean", "count"])
    hourly = hourly[hourly["count"] >= MIN_MINUTES_PER_HOUR]["mean"]
    day = hourly.resample("1D").agg(["mean", "count"])
    day = day[day["count"] >= MIN_HOURS]
    return day["mean"] * 24 / 1000                    # average W over the day -> kWh


def main():
    if not os.path.exists(RAW):
        sys.exit(f"Missing {RAW}\nPut the I-BLEND energy_dataset folder in data/raw/iblend/.")
    df = pd.read_csv(RAW, na_values=["NA"])
    t = pd.to_datetime(df.pop("timestamp"), unit="s", utc=True).dt.tz_convert("Asia/Kolkata").dt.tz_localize(None)
    df.index = t
    rows = []
    for name, b in BUILDINGS.items():
        parts = [daily_kwh(df[c]) for c in b["columns"]]
        kwh = pd.concat(parts, axis=1, sort=True).dropna().sum(axis=1)    # hostels: mains + backup, only when both are known
        kwh = kwh[kwh > 0]
        med = kwh.median()
        kwh = kwh[(kwh >= 0.1 * med) & (kwh <= 5 * med)]       # same outlier rule as the BDG2 cleaning
        sqm = b["ft2"] * FT2_TO_M2
        rows.append(pd.DataFrame({"building": name, "category": b["category"], "sqm": round(sqm, 1),
                                  "yearbuilt": YEAR_BUILT, "date": kwh.index.date, "kwh": kwh.to_numpy()}))
        print(f"{name:13s} {len(kwh):5d} days  {kwh.index.min().date()} to {kwh.index.max().date()}  "
              f"median {med:8.0f} kWh/day  {kwh.mean() * 365 / sqm:6.0f} kWh/m2/yr")
    out = pd.concat(rows, ignore_index=True)
    out["date"] = pd.to_datetime(out["date"])
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    out.to_parquet(OUT, index=False)
    print(f"saved {len(out)} building-days to {OUT}")


if __name__ == "__main__":
    main()
