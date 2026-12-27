"""
The campus dataset for problem statement #23: hour by hour, for the seven IIIT-Delhi buildings in
I-BLEND, the electricity used, the number of people present (Wi-Fi connections: the dataset's
occupancy count, our "students present"), the academic calendar and the day's weather.

    energy      minute power (W) per building  -> kWh in each hour (at least 30 minutes measured)
    occupancy   people counted every 10 minutes -> mean count in each hour (at least 3 of 6 counts)
    calendar    working day (0/1) and academic activity (H = high, L = low), 2014-2017
    weather     Delhi daily mean, max and dew point (Open-Meteo archive, fetched earlier)

Cleaning is recorded step by step (rows kept and dropped) so the "How the model was built" page can
show it. The raw files and this output stay in data/ (gitignored): I-BLEND shows no licence for
redistribution, so only aggregates (charts, error tables) are ever committed.

Data: Rashid, Singh & Singh (2019), I-BLEND, https://doi.org/10.6084/m9.figshare.c.3893581.v1
Run from the repo folder:   python ml/campus/build_campus_hourly.py
"""
import glob
import json
import os
import sys

import numpy as np
import pandas as pd

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
RAW = os.path.join(ROOT, "data", "raw", "iblend")
OUT = os.path.join(ROOT, "data", "processed", "campus_hourly.parquet")
CLEANING = os.path.join(ROOT, "data", "processed", "campus_cleaning.json")
TZ = "Asia/Kolkata"

# building -> (power columns in all_buildings_power.csv, occupancy file, group used by the app)
BUILDINGS = {
    "Academic":     (["Academic"], "ACB", "academic"),
    "Lecture":      (["Lecture"], "LCB", "academic"),
    "Library":      (["Library"], "LB", "academic"),
    "Dining":       (["Mess"], "DB", "dining"),
    "Facilities":   (["Facilities"], "SRB", "facilities"),
    "Boys hostel":  (["Boys_main", "Boys_backup"], "BH", "hostel"),
    "Girls hostel": (["Girls_main", "Girls_backup"], "GH", "hostel"),
}


def local(ts: pd.Series) -> pd.DatetimeIndex:
    return pd.DatetimeIndex(pd.to_datetime(ts, unit="s", utc=True).dt.tz_convert(TZ).dt.tz_localize(None))


def hourly_kwh(power_w: pd.Series) -> pd.Series:
    p = power_w.dropna()
    p = p[p >= 0]
    h = p.resample("1h").agg(["mean", "count"])
    return h.loc[h["count"] >= 30, "mean"] / 1000.0          # mean W over the hour -> kWh in that hour


def main():
    power_file = os.path.join(RAW, "energy_dataset", "all_buildings_power.csv")
    if not os.path.exists(power_file):
        sys.exit(f"Missing {power_file}. Put the I-BLEND folders in data/raw/iblend/.")
    print("reading minute power (about 200 MB)…")
    power = pd.read_csv(power_file, na_values=["NA"])
    power.index = local(power.pop("timestamp"))

    cal = pd.concat([pd.read_csv(f) for f in sorted(glob.glob(os.path.join(RAW, "calendar", "iiitd_calender_schedule", "*.csv")))])
    cal["date"] = pd.to_datetime(cal.pop("Date"))
    cal = cal.drop_duplicates("date").set_index("date")
    weather = pd.read_csv(os.path.join(RAW, "delhi_weather.csv"), parse_dates=["date"]).set_index("date")

    rows, steps = [], {}
    for name, (cols, occ_file, group) in BUILDINGS.items():
        parts = [hourly_kwh(power[c]) for c in cols]
        kwh = pd.concat(parts, axis=1, sort=True).dropna().sum(axis=1)      # hostels: mains + backup, both measured
        n_measured = len(kwh)
        occ = pd.read_csv(os.path.join(RAW, "IIITD_occupancy_dataset", f"{occ_file}.csv"))
        occ.index = local(occ.pop("timestamp"))
        o = occ["occupancy_count"].clip(lower=0).resample("1h").agg(["mean", "count"])
        o = o.loc[o["count"] >= 3, "mean"]
        d = pd.DataFrame({"kwh": kwh}).join(o.rename("people"), how="inner")
        n_with_people = len(d)
        # extreme spikes: more than 5 interquartile ranges above the upper quartile (meter glitches)
        q1, q3 = d["kwh"].quantile([0.25, 0.75])
        spike = d["kwh"] > q3 + 5 * (q3 - q1)
        zero_run = d["kwh"] <= 0.001                                        # meter reading zero: no data, not no use
        d = d[~spike & ~zero_run]
        d["date"] = d.index.normalize()
        d = d.join(cal, on="date", how="inner").join(weather, on="date", how="inner")
        steps[name] = {"hours_measured": int(n_measured), "with_people_count": int(n_with_people),
                       "spikes_removed": int(spike.sum()), "zero_hours_removed": int(zero_run.sum()),
                       "with_calendar_and_weather": int(len(d))}
        d["building"], d["group"], d["hour"] = name, group, d.index.hour
        print(f"{name:13s} {len(d):6d} hours  {d.index.min():%Y-%m-%d} to {d.index.max():%Y-%m-%d}  "
              f"median {d['kwh'].median():6.1f} kWh/h, {d['people'].median():5.0f} people")
        rows.append(d.reset_index(names="time"))
    out = pd.concat(rows, ignore_index=True)
    out["dow"] = out["time"].dt.dayofweek
    out["month"] = out["time"].dt.month
    out["high_activity"] = (out.pop("activity") == "H").astype(int)
    out["cdd"] = (out["temp_mean"] - 24).clip(lower=0)                         # cooling degree-days, comfort 24 °C
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    out.to_parquet(OUT, index=False)
    json.dump(steps, open(CLEANING, "w"), indent=1)
    print(f"saved {len(out):,} building-hours to {OUT}")


if __name__ == "__main__":
    main()
