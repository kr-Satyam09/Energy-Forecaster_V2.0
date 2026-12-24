"""
The home forecaster: daily units for an Indian home, for the next 1 to 14 days.

Same idea as the building model, LEVEL x SHAPE:
  LEVEL  how much this home uses on an ordinary day. From the person's last bill if they give one;
         otherwise the typical level for homes of its type (no AC / geyser / AC) in that season.
  SHAPE  how each day moves around that level: hotter or more humid than the last month means more
         fans and AC; the day of the week; the time of year. Learned by a gradient-boosted tree on
         the ratio  day's kWh / the home's mean over the 30 days before.

Honest testing: homes are split into 5 groups; each group is forecast by a model that never saw it
(GroupKFold). For every home, a forecast is made every 14 days from its own past 30 days only, and
compared with what the meter read over the next 14 days. Errors are WAPE (total absolute error /
total use), the same measure as the building model.

Run from the repo folder, after build_home_daily.py and fetch_home_weather.py:
    python ml/homes/train_home.py
Writes models/home_model.joblib (tree splits + typical levels as percentiles: no household's data)
and reports/home_metrics.json. Without the weather files it still runs, without weather features,
so the gain from weather can be measured.
"""
import json
import os

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.model_selection import GroupKFold

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
DAILY = os.path.join(ROOT, "data", "processed", "homes_daily.parquet")
WX = os.path.join(ROOT, "data", "raw", "homes")
MODEL = os.path.join(ROOT, "models", "home_model.joblib")
REPORT = os.path.join(ROOT, "reports", "home_metrics.json")
VERSION = "home-1.0.0"
HIST, AHEAD, EVERY = 30, 14, 14
TYPES = ["basic", "water_heater", "ac", "unknown"]
SEASON = {12: "winter", 1: "winter", 2: "winter", 3: "summer", 4: "summer", 5: "summer", 6: "summer",
          7: "monsoon", 8: "monsoon", 9: "monsoon", 10: "monsoon", 11: "winter"}
COMFORT_C = 24.0     # above this daily mean temperature, fans and AC start to matter


def load():
    d = pd.read_parquet(DAILY)
    files = {p: os.path.join(WX, f"weather_{p}.csv") for p in d["place"].unique()}
    have = all(os.path.exists(f) for f in files.values())
    if have:
        w = pd.concat([pd.read_csv(f, parse_dates=["date"]).assign(place=p) for p, f in files.items()])
        d = d.merge(w, on=["place", "date"], how="inner")
    return d.sort_values(["home", "date"]).reset_index(drop=True), have


def add_features(d: pd.DataFrame, weather: bool) -> pd.DataFrame:
    """Features known in advance for a forecast day, plus the home's past-30-day context."""
    d = d.copy()
    g = d.groupby("home", group_keys=False)
    # the level: mean of the 30 calendar days before (needs at least 20 readings in them)
    roll = g.apply(lambda x: x.set_index("date")["kwh"].shift(1).rolling(f"{HIST}D", min_periods=20).mean().values)
    d["level"] = np.concatenate(roll.values)
    d["dow"] = d["date"].dt.dayofweek
    d["month"] = d["date"].dt.month
    for t in TYPES:
        d[f"is_{t}"] = (d["type"] == t).astype(int)
    if weather:
        # "warmer than the last month?": compare with the place's own weather over the 30 days
        # before (every calendar day, whether or not this home's meter had data that day)
        d["cdd"] = (d["temp_mean"] - COMFORT_C).clip(lower=0)
        w = pd.concat([pd.read_csv(os.path.join(WX, f"weather_{p}.csv"), parse_dates=["date"]).assign(place=p)
                       for p in d["place"].unique()])
        w["cdd"] = (w["temp_mean"] - COMFORT_C).clip(lower=0)
        cols = ["temp_max", "temp_mean", "dew_mean", "cdd"]
        ref = (w.sort_values("date").set_index("date").groupby("place")[cols]
               .apply(lambda x: x.shift(1).rolling(f"{HIST}D", min_periods=20).mean()).reset_index())
        ref = ref.rename(columns={c: f"{c}_ref" for c in cols})
        d = d.merge(ref, on=["place", "date"], how="left")
        for c in cols:
            d[f"{c}_d"] = d[c] - d[f"{c}_ref"]
    return d


def feature_list(weather: bool):
    f = ["dow", "month"] + [f"is_{t}" for t in TYPES]
    if weather:
        f += ["temp_max", "temp_mean", "dew_mean", "cdd", "temp_max_d", "temp_mean_d", "dew_mean_d", "cdd_d"]
    return f


def origins(d: pd.DataFrame):
    """(home, first forecast day) pairs: every 14 days, once 30 days of history exist."""
    out = []
    for h, x in d.groupby("home"):
        days = x["date"]
        t = days.min() + pd.Timedelta(days=HIST)
        while t + pd.Timedelta(days=AHEAD - 1) <= days.max():
            out.append((h, t))
            t += pd.Timedelta(days=EVERY)
    return out


def typical_levels(train: pd.DataFrame) -> dict:
    """Median daily kWh per home type and season: each home's median counts once."""
    x = train.assign(season=train["month"].map(SEASON))
    per_home = x.groupby(["type", "season", "home"])["kwh"].median().reset_index()
    out = {}
    for (t, s), v in per_home.groupby(["type", "season"])["kwh"]:
        out.setdefault(t, {})[s] = {"p10": float(v.quantile(.1)), "p50": float(v.median()), "p90": float(v.quantile(.9)), "n": int(v.size)}
    return out


def fit(train: pd.DataFrame, feats):
    x = train.dropna(subset=["level"] + feats)
    x = x[x["level"] > 0.2]
    y = np.log((x["kwh"] / x["level"]).clip(0.05, 20))               # log-ratio: robust to spikes
    m = HistGradientBoostingRegressor(max_iter=300, learning_rate=0.05, max_leaf_nodes=31, min_samples_leaf=80,
                                      l2_regularization=1.0, random_state=0)
    m.fit(x[feats], y)
    return m


def evaluate(d, feats, folds=5):
    homes = d["home"].unique()
    gkf = GroupKFold(n_splits=folds)
    rows = []
    for tr_idx, te_idx in gkf.split(homes, groups=homes):
        tr_h, te_h = set(homes[tr_idx]), set(homes[te_idx])
        train, test = d[d["home"].isin(tr_h)], d[d["home"].isin(te_h)]
        model = fit(train, feats)
        typ = typical_levels(train)
        for h, t0 in origins(test):
            x = test[test["home"] == h]
            hist = x[(x["date"] < t0) & (x["date"] >= t0 - pd.Timedelta(days=HIST))]
            fut = x[(x["date"] >= t0) & (x["date"] < t0 + pd.Timedelta(days=AHEAD))].dropna(subset=feats)
            if len(hist) < 20 or len(fut) < 10:
                continue
            level = hist["kwh"].mean()                                  # what a 30-day bill tells us
            if "cdd" in feats:   # as in the app: compare each forecast day with the bill's month
                fut = fut.copy()
                for c in ["temp_max", "temp_mean", "dew_mean", "cdd"]:
                    fut[f"{c}_d"] = fut[c] - hist[c].mean()
            ratio = np.exp(model.predict(fut[feats].assign(level=level)[feats]))
            # without a bill: the typical level for this type and season (from other homes only)
            ttype = x["type"].iloc[0]
            season = SEASON[int(t0.month)]
            tl = typ.get(ttype, {}).get(season, {}).get("p50")
            for (_, r), q in zip(fut.iterrows(), ratio):
                rows.append({"home": h, "type": ttype, "source": x["source"].iloc[0], "origin": t0, "date": r["date"],
                             "actual": r["kwh"], "flat": level, "bill": level * q,
                             "typical": (tl * q) if tl else np.nan})
    return pd.DataFrame(rows)


def wape(a, p):
    m = ~np.isnan(p)
    return float(np.abs(a[m] - p[m]).sum() / a[m].sum() * 100)


def summarise(r: pd.DataFrame) -> dict:
    def block(x):
        tot = x.groupby(["home", "origin"])[["actual", "flat", "bill", "typical"]].sum()
        return {
            "daily_wape": {k: round(wape(x["actual"].values, x[k].values), 1) for k in ["typical", "flat", "bill"]},
            "total_14d_error": {k: round(wape(tot["actual"].values, tot[k].values), 1) for k in ["typical", "flat", "bill"]},
            "forecasts": int(len(tot)), "days": int(len(x)), "homes": int(x["home"].nunique()),
        }
    out = {"all": block(r)}
    for t, x in r.groupby("type"):
        out[f"type_{t}"] = block(x)
    for s, x in r.groupby(r["date"].dt.month.map(SEASON)):
        out[f"season_{s}"] = block(x)
    return out


def main():
    d, weather = load()
    print(f"{d['home'].nunique()} homes, {len(d):,} days; weather: {'yes' if weather else 'NO (files missing)'}")
    d = add_features(d, weather)
    feats = feature_list(weather)
    r = evaluate(d, feats)
    summary = summarise(r)
    print(json.dumps(summary["all"], indent=1))
    for k, v in summary.items():
        if k.startswith(("type_", "season_")):
            print(f"{k:22s} daily WAPE  flat {v['daily_wape']['flat']:5.1f}  bill {v['daily_wape']['bill']:5.1f}  typical {v['daily_wape']['typical']:5.1f}  ({v['homes']} homes)")
    # ranges: where the real day landed around the forecast, 8 times out of 10, in the honest test
    bands = {}
    for k in ["bill", "typical"]:
        q = (r["actual"] / r[k]).replace([np.inf, -np.inf], np.nan).dropna()
        bands[k] = [round(float(q.quantile(.1)), 3), round(float(q.quantile(.9)), 3)]
    summary["bands_10_90"] = bands
    print("ranges (x forecast, 10th to 90th percentile):", bands)
    final = fit(d, feats)
    os.makedirs(os.path.dirname(MODEL), exist_ok=True)
    joblib.dump({"version": VERSION, "model": final, "features": feats, "weather": weather, "hist_days": HIST,
                 "comfort_c": COMFORT_C, "typical": typical_levels(d), "types": TYPES, "bands": bands}, MODEL)
    os.makedirs(os.path.dirname(REPORT), exist_ok=True)
    meta = {"version": VERSION, "weather": weather, "homes": int(d["home"].nunique()), "days": int(len(d)),
            "test": "GroupKFold(5) by home; a forecast every 14 days from the home's own past 30 days",
            "sources": ["eMARC (Prayas Energy Group), Maharashtra and Uttar Pradesh, 2018-2020",
                        "IIT Bombay SEIL residential building, Mumbai, 2016-2018"]}
    json.dump({**meta, "results": summary}, open(REPORT, "w"), indent=1)
    print(f"saved {MODEL} and {REPORT}")


if __name__ == "__main__":
    main()
