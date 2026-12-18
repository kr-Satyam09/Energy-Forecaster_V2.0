"""
Test the deployed model on Indian buildings it has never seen: the IIIT-Delhi campus (I-BLEND).

It runs the website's own prediction code (backend/app/predictor.py) the way the app is used:
the 30 days before a date are given as a bill (one total) or as daily readings, and the next
14 days are forecast. Start dates move forward 28 days at a time over 2013-2017.

Run from the repo folder, after build_iblend_daily.py and fetch_delhi_weather.py:
    python ml/india/evaluate_iblend.py

Writes reports/india_iblend_metrics.json (summary numbers only, no raw data).
"""
import argparse
import json
import os
import sys

import numpy as np
import pandas as pd

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "backend"))
sys.path.insert(0, ROOT)
from app.predictor import Predictor  # noqa: E402

DAILY = os.path.join(ROOT, "data", "processed", "iblend_daily.parquet")
WEATHER = os.path.join(ROOT, "data", "raw", "iblend", "delhi_weather.csv")
MODEL = os.path.join(ROOT, "models", "nonresidential_model.joblib")
BDG2 = os.path.join(ROOT, "reports", "nonresidential_metrics.json")
OUT = os.path.join(ROOT, "reports", "india_iblend_metrics.json")
BILL_DAYS, HORIZON, STEP = 30, 14, 28
MODES = ["flat", "typical", "bill", "readings"]


def run(daily: pd.DataFrame, weather: pd.DataFrame, pred: Predictor) -> pd.DataFrame:
    rows = []
    for name, g in daily.groupby("building", sort=False):
        g = g.set_index("date").sort_index()
        cat, sqm, yb = g["category"].iloc[0], float(g["sqm"].iloc[0]), int(g["yearbuilt"].iloc[0])
        for D in pd.date_range(g.index.min() + pd.Timedelta(days=BILL_DAYS), g.index.max() - pd.Timedelta(days=HORIZON - 1), freq=f"{STEP}D"):
            w = g.loc[D - pd.Timedelta(days=BILL_DAYS): D - pd.Timedelta(days=1), "kwh"]
            f = g.loc[D: D + pd.Timedelta(days=HORIZON - 1), "kwh"]
            if len(w) < 20 or len(f) < 10:
                continue
            ww, fw = weather.reindex(w.index.date), weather.reindex(f.index.date)
            if ww.isna().any().any() or fw.isna().any().any():
                continue
            out = {"typical": pred.forecast(cat, sqm, yb, fw),
                   "bill": pred.forecast(cat, sqm, yb, fw, bill_kwh=float(w.sum()), bill_weather=ww),
                   "readings": pred.forecast(cat, sqm, yb, fw, readings=w.to_numpy(), readings_weather=ww)}
            frame = pd.DataFrame({"building": name, "category": cat, "origin": D, "h": (f.index - D).days,
                                  "y": f.to_numpy(), "flat": w.mean()})
            for m, r in out.items():
                frame[m] = [d["kwh"] for d in r["days"]]
                frame[m + "_low"] = [d["low"] for d in r["days"]]
                frame[m + "_high"] = [d["high"] for d in r["days"]]
            rows.append(frame)
    return pd.concat(rows, ignore_index=True)


def summarise(R: pd.DataFrame) -> dict:
    def block(x):
        res = {}
        for m in MODES:
            wk = x[x["h"] < 7].groupby(["building", "origin"]).agg(a=("y", "sum"), p=(m, "sum"))
            res[m] = {"wape": float(np.abs(x["y"] - x[m]).sum() / x["y"].sum()),
                      "week_total_median_ape": float(np.median(np.abs(wk["p"] - wk["a"]) / wk["a"]))}
            if m != "flat":
                res[m]["inside_shown_range"] = float(((x["y"] >= x[m + "_low"]) & (x["y"] <= x[m + "_high"])).mean())
        return res
    out = {"buildings": int(R["building"].nunique()), "forecasts": int(R.groupby(["building", "origin"]).ngroups),
           "forecast_days": len(R), "overall": block(R),
           "per_building": {b: {"category": g["category"].iloc[0], **block(g)} for b, g in R.groupby("building")}}
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--weather", default=WEATHER)
    ap.add_argument("--out", default=OUT)
    a = ap.parse_args()
    for p, how in ((DAILY, "python ml/india/build_iblend_daily.py"), (a.weather, "python ml/india/fetch_delhi_weather.py")):
        if not os.path.exists(p):
            sys.exit(f"Missing {p}\nRun: {how}")
    daily = pd.read_parquet(DAILY)
    weather = pd.read_csv(a.weather, parse_dates=["date"]).set_index("date")
    weather.index = weather.index.date
    pred = Predictor(MODEL)
    R = run(daily, weather, pred)
    res = summarise(R)

    # Typical level: where each building's real yearly kWh per m2 sits against the model's range.
    levels = {}
    for b, g in daily.groupby("building"):
        t = pred.typical_yearly_per_m2(g["category"].iloc[0])
        levels[b] = {"actual_kwh_per_m2_year": round(float(g["kwh"].mean() * 365 / g["sqm"].iloc[0]), 1),
                     "model_p10_p50_p90": [round(t[k], 1) for k in ("p10", "p50", "p90")]}
    res["yearly_level"] = levels
    # The BDG2 training data drops buildings using under 10 kWh/m2 a year (a meter that misses most
    # loads). The same rule here removes the Lecture building, so this is the like-for-like number.
    from ml.nonresidential import prepare as P
    keep = [b for b, lv in levels.items() if P.EUI_MIN <= lv["actual_kwh_per_m2_year"] <= P.EUI_MAX]
    res["overall_same_cleaning_as_training"] = {"buildings": keep, **summarise(R[R["building"].isin(keep)])["overall"]}
    res["model_version"] = pred.version
    res["setup"] = {"history_days": BILL_DAYS, "horizon_days": HORIZON, "start_every_days": STEP,
                    "data": "I-BLEND, IIIT-Delhi, 2013-2017 (Rashid, Singh & Singh 2019)",
                    "weather": "Open-Meteo archive (CC BY 4.0)"}
    if os.path.exists(BDG2):
        b = json.load(open(BDG2)).get("realistic_use", {})
        res["bdg2_for_comparison"] = {m: b[m] for m in ("flat", "bill", "readings") if m in b}

    o = res["overall"]
    print(f"\nI-BLEND: {res['buildings']} buildings, {res['forecasts']} forecasts, {res['forecast_days']} forecast days")
    print(f"{'':10s} {'daily WAPE':>11s} {'7-day total':>12s} {'inside range':>13s}")
    for m in MODES:
        print(f"{m:10s} {o[m]['wape']:11.1%} {o[m]['week_total_median_ape']:12.1%} "
              f"{o[m].get('inside_shown_range', float('nan')):13.0%}")
    o2 = res["overall_same_cleaning_as_training"]
    print(f"\nSame cleaning rule as training ({len(o2['buildings'])} buildings): "
          + ", ".join(f"{m} {o2[m]['wape']:.1%}" for m in ("flat", "bill", "readings")))
    print(f"\n{'building':13s} {'category':20s} {'flat':>6s} {'bill':>6s} {'readings':>9s} {'actual kWh/m2/yr':>17s} {'model p10-p90':>14s}")
    for bname, r in res["per_building"].items():
        lv = levels[bname]
        print(f"{bname:13s} {r['category']:20s} {r['flat']['wape']:6.1%} {r['bill']['wape']:6.1%} {r['readings']['wape']:9.1%} "
              f"{lv['actual_kwh_per_m2_year']:17.0f} {lv['model_p10_p50_p90'][0]:6.0f}-{lv['model_p10_p50_p90'][2]:.0f}")
    os.makedirs(os.path.dirname(a.out), exist_ok=True)
    with open(a.out, "w") as fh:
        json.dump(res, fh, indent=2)
    print(f"\nsaved {a.out}")


if __name__ == "__main__":
    main()
