"""
One table of daily electricity use for Indian homes, from two open datasets:

  eMARC (Prayas Energy Group): whole-home meters in 116 homes in Maharashtra and Uttar Pradesh,
    2018-2020, with the home's type (basic / geyser but no AC / with AC).
    Processed data on Harvard Dataverse; about the project: https://prayaspune.org/peg/about-emarc
  IIT Bombay (SEIL): 39 three-bedroom flats in one building in Powai, Mumbai, hourly, 2016-2018.
    Hourly data shared on figshare: https://figshare.com/s/a4aedbe2ae2aadc5618b
    The flats' appliances are not published, so their type is "unknown".

Cleaning (the same rules for both):
  - a day counts only if the meter covered it (eMARC: the published daily value; IIT Bombay: at
    least 22 of 24 hours present);
  - days with almost no use (under 0.2 kWh: meter off, or nobody home) and impossible values
    (over 60 kWh in a home) are dropped;
  - a home needs at least 60 good days to be kept.

Run from the repo folder:  python ml/homes/build_home_daily.py
Writes data/processed/homes_daily.parquet (data/ is gitignored, so it is never committed).
"""
import glob
import os
import sys

import pandas as pd

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
EMARC = os.path.join(ROOT, "data", "raw", "emarc", "eMAR daily consumption.csv")
IITB = os.path.join(ROOT, "data", "raw", "iitb")
OUT = os.path.join(ROOT, "data", "processed", "homes_daily.parquet")
MIN_KWH, MAX_KWH, MIN_DAYS, MIN_HOURS = 0.2, 60.0, 60, 22

TYPES = {"Basic": "basic", "Water Heaters but no AC": "water_heater", "With Air Conditioners": "ac"}
PLACE = {"Pune city": "pune_city", "Pune": "pune_rural", "Aurangabad": "aurangabad",
         "Kanpur rural": "kanpur_rural", "Gonda": "gonda"}


def emarc() -> pd.DataFrame:
    d = pd.read_csv(EMARC, encoding="utf-8-sig")
    d = d[d["Deployment type"] == "Mainline"]                      # whole home, not single appliances
    return pd.DataFrame({
        "home": "emarc_" + d["household_id"].astype(str),
        "source": "emarc",
        "place": d["Region"].map(PLACE),
        "type": d["Household type"].map(TYPES),
        "date": pd.to_datetime(d["Date"], format="%m/%d/%Y"),
        "kwh": d["Daily consumption (kWh)"].astype(float),
    })


def iitb() -> pd.DataFrame:
    parts = []
    for f in sorted(glob.glob(os.path.join(IITB, "*.csv"))):
        h = pd.read_csv(f)
        ts = pd.to_datetime(h["TS"], unit="s", utc=True).dt.tz_convert("Asia/Kolkata")
        wh = h[["W1", "W2", "W3"]].sum(axis=1, min_count=1)
        day = pd.DataFrame({"date": ts.dt.tz_localize(None).dt.normalize(), "kwh": wh / 1000})
        g = day.groupby("date")["kwh"].agg(["sum", "count"]).reset_index()
        g = g[g["count"] >= MIN_HOURS]
        g["kwh"] = g["sum"] * 24 / g["count"]                      # scale a 22-23 hour day to 24
        g["home"] = "iitb_" + os.path.splitext(os.path.basename(f))[0]
        parts.append(g[["home", "date", "kwh"]])
    d = pd.concat(parts)
    d["source"], d["place"], d["type"] = "iitb", "mumbai_powai", "unknown"
    return d


def main():
    if not os.path.exists(EMARC):
        sys.exit(f"Missing {EMARC}")
    frames = [emarc()]
    if glob.glob(os.path.join(IITB, "*.csv")):
        frames.append(iitb())
    else:
        print("IIT Bombay files not found in data/raw/iitb/; using eMARC only")
    d = pd.concat(frames, ignore_index=True)
    n0 = len(d)
    d = d[(d["kwh"] >= MIN_KWH) & (d["kwh"] <= MAX_KWH)]
    keep = d.groupby("home")["date"].transform("count") >= MIN_DAYS
    d = d[keep].sort_values(["home", "date"]).reset_index(drop=True)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    d.to_parquet(OUT, index=False)
    print(f"{len(d):,} good home-days kept of {n0:,}; {d['home'].nunique()} homes")
    print(d.groupby(["source", "type"])["home"].nunique().to_string())
    print(d.groupby("source")["kwh"].median().round(2).rename("median kWh a day").to_string())


if __name__ == "__main__":
    main()
