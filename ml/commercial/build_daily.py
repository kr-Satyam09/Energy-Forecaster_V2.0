"""
Reduce BDG2 hourly electricity data to one row per building per day.

Input  (from the BDG2 repo, downloaded with git lfs):
    data/metadata/metadata.csv
    data/weather/weather.csv
    data/meters/cleaned/electricity_cleaned.csv
Output:
    bdg2_daily.parquet  (or bdg2_daily.csv.gz if pyarrow is not installed)

Each output row = one building on one day, with:
    total kWh, kWh per m2 (the target), building type, floor area,
    daily weather for that building's site, and calendar features.

Usage (VS Code play button works with the defaults):
    Put the three BDG2 files in  data/raw/bdg2/metadata/metadata.csv
                                 data/raw/bdg2/weather/weather.csv
                                 data/raw/bdg2/meters/cleaned/electricity_cleaned.csv
    then run:  python build_daily.py
    or point elsewhere:  python build_daily.py --bdg2 "C:/path/to/bdg2/data"
"""
import argparse
import os
import sys

import numpy as np
import pandas as pd

MIN_HOURS = 20          # a day needs at least 20 of 24 hourly readings to be kept
HDD_CDD_BASE_C = 18.0   # base temperature for heating/cooling degree-days

META_COLS = ["building_id", "site_id", "primaryspaceusage", "sub_primaryspaceusage",
             "sqm", "timezone"]
META_OPTIONAL = ["yearbuilt", "numberoffloors", "lat", "lng"]   # kept only if present


def load_metadata(path):
    meta = pd.read_csv(path)
    missing = [c for c in META_COLS if c not in meta.columns]
    if missing:
        sys.exit(f"metadata.csv is missing columns: {missing}")
    keep = META_COLS + [c for c in META_OPTIONAL if c in meta.columns]
    meta = meta[keep].copy()
    before = len(meta)
    meta = meta[meta["primaryspaceusage"].notna() & (meta["sqm"] > 0)]
    print(f"metadata: {before} buildings, {len(meta)} with a type and floor area > 0")
    return meta


def daily_electricity(path):
    """Hourly wide table (one column per building) -> daily long table."""
    header = pd.read_csv(path, nrows=0).columns
    dtypes = {c: "float32" for c in header if c != "timestamp"}   # halves memory use
    hourly = pd.read_csv(path, dtype=dtypes, parse_dates=["timestamp"]).set_index("timestamp")
    print(f"electricity: {hourly.shape[1]} buildings x {hourly.shape[0]} hours")

    total = hourly.resample("D").sum(min_count=1)
    hours = hourly.resample("D").count()
    # Fill a few missing hours by scaling up to 24 h; drop days with too few readings.
    kwh = (total * 24.0 / hours).where(hours >= MIN_HOURS)

    daily = kwh.stack().reset_index()          # stack drops NaN, so only valid days remain
    daily.columns = ["date", "building_id", "kwh"]
    daily = daily[daily["kwh"] > 0]
    print(f"electricity: {len(daily):,} valid building-days (>= {MIN_HOURS} h of readings)")
    return daily


def daily_weather(path):
    w = pd.read_csv(path, parse_dates=["timestamp"])

    # Diagnostic: if timestamps are local time, the hottest hour should be mid-afternoon.
    # A peak around 20:00-23:00 for North American sites would suggest UTC timestamps.
    peak = (w.dropna(subset=["airTemperature"])
              .assign(hour=lambda d: d["timestamp"].dt.hour)
              .groupby(["site_id", "hour"])["airTemperature"].mean()
              .groupby("site_id").idxmax().map(lambda t: t[1]))
    print("weather: hour of day with highest mean temperature, per site")
    print("  " + ", ".join(f"{s}={h}" for s, h in peak.items()))

    w["date"] = w["timestamp"].dt.normalize()
    w["precipDepth1HR"] = w["precipDepth1HR"].clip(lower=0)   # -1 means "trace" in ISD data
    d = (w.groupby(["site_id", "date"])
           .agg(temp_mean=("airTemperature", "mean"),
                temp_min=("airTemperature", "min"),
                temp_max=("airTemperature", "max"),
                dew_mean=("dewTemperature", "mean"),
                wind_mean=("windSpeed", "mean"),
                cloud_mean=("cloudCoverage", "mean"),
                precip_sum=("precipDepth1HR", "sum"))
           .reset_index())
    d["hdd"] = (HDD_CDD_BASE_C - d["temp_mean"]).clip(lower=0)
    d["cdd"] = (d["temp_mean"] - HDD_CDD_BASE_C).clip(lower=0)
    print(f"weather: {len(d):,} site-days")
    return d


def build(bdg2_dir, out_dir):
    meta = load_metadata(os.path.join(bdg2_dir, "metadata", "metadata.csv"))
    elec = daily_electricity(os.path.join(bdg2_dir, "meters", "cleaned", "electricity_cleaned.csv"))
    weather = daily_weather(os.path.join(bdg2_dir, "weather", "weather.csv"))

    df = elec.merge(meta, on="building_id", how="inner")
    df = df.merge(weather, on=["site_id", "date"], how="left")

    df["kwh_per_sqm"] = df["kwh"] / df["sqm"]
    df["dow"] = df["date"].dt.dayofweek
    df["month"] = df["date"].dt.month
    df["is_weekend"] = (df["dow"] >= 5).astype("int8")
    df["temp_missing"] = df["temp_mean"].isna().astype("int8")

    for c in df.select_dtypes("float64").columns:
        df[c] = df[c].astype("float32")
    df = df.sort_values(["building_id", "date"]).reset_index(drop=True)

    os.makedirs(out_dir, exist_ok=True)
    try:
        import pyarrow  # noqa: F401
        out = os.path.join(out_dir, "bdg2_daily.parquet")
        df.to_parquet(out, index=False)
    except ImportError:
        out = os.path.join(out_dir, "bdg2_daily.csv.gz")
        df.to_csv(out, index=False, compression="gzip")

    print("\n=== summary ===")
    print(f"rows: {len(df):,}   buildings: {df['building_id'].nunique()}   "
          f"dates: {df['date'].min().date()} to {df['date'].max().date()}")
    print(f"days missing weather: {df['temp_missing'].mean():.1%}")
    print("buildings per type:")
    print(df.groupby("primaryspaceusage")["building_id"].nunique()
            .sort_values(ascending=False).to_string())
    print(f"\nsaved {out}  ({os.path.getsize(out) / 1e6:.1f} MB)")


if __name__ == "__main__":
    repo = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--bdg2", default=os.path.join(repo, "data", "raw", "bdg2"),
                   help="folder containing metadata/, weather/ and meters/cleaned/")
    p.add_argument("--out", default=os.path.join(repo, "data", "processed"))
    a = p.parse_args()
    build(a.bdg2, a.out)
