"""
Train and evaluate the non-residential building model on the daily BDG2 data.

Run from VS Code with the play button (no arguments needed), after build_daily.py.

Design: prediction = LEVEL x SHAPE
  LEVEL  how much this building uses on a typical day (kWh per m2).
         First evaluation (v0) showed that building type, floor area and weather
         cannot predict this for a new building (R2 ~ 0): same-type buildings
         differ by 5x or more. So LEVEL comes from the user's own bill
         (30 days of usage) or, without a bill, from the category median with
         a wide range.
  SHAPE  how usage moves around that level with weather, weekday and season.
         This is learnable and is what the gradient-boosting model predicts.

Evaluation:
  - realistic use (headline): the 30 days just before a date predict the next 14 days,
    as a bill or as daily readings; rolling dates; unseen buildings
  - unseen buildings (GroupKFold by building) and unseen sites (GroupKFold by site)
  - without a bill: model vs category / category x month medians
  - with a 30-day bill: model vs "repeat the 30-day average" and a
    bill-scaled category x month profile

Outputs:
  models/nonresidential_model.joblib        model + metadata (not committed to git)
  reports/nonresidential_metrics.json       all evaluation numbers
"""
import json
import os
import sys
import time
from datetime import date

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.model_selection import GroupKFold

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, REPO)   # lets the play button work: `ml` is imported as a package
from ml.nonresidential import prepare as P  # noqa: E402

DATA = os.path.join(REPO, "data", "processed", "bdg2_daily.parquet")
MODEL_OUT = os.path.join(REPO, "models", "nonresidential_model.joblib")
METRICS_OUT = os.path.join(REPO, "reports", "nonresidential_metrics.json")

SEED = 42
N_FOLDS = 5
CALIBRATION_DAYS = 30
MODEL_VERSION = "nonresidential-1.1.0"
SHAPE = "shape"   # log(kWh/m2) minus the building's mean log(kWh/m2)


def make_model():
    return HistGradientBoostingRegressor(
        learning_rate=0.05,
        max_iter=300,
        max_leaf_nodes=31,
        min_samples_leaf=1000,
        l2_regularization=1.0,
        categorical_features="from_dtype",
        random_state=SEED,
    )


def add_shape(df):
    df = df.copy()
    df["level"] = df.groupby("building_id")[P.TARGET].transform("mean")
    df[SHAPE] = df[P.TARGET] - df["level"]
    return df


def level_priors(train):
    """Per category: median and 10th/90th percentile of building mean log(kWh/m2)."""
    lv = train.groupby("building_id").agg(category=("category", "first"), level=("level", "first"))
    return lv.groupby("category", observed=True)["level"].quantile([0.1, 0.5, 0.9]).unstack()


def scores(y, p):
    """y, p in kWh per m2 per day."""
    err = np.abs(y - p)
    ly, lp = np.log(y), np.log(p)
    return {
        "wape": float(err.sum() / y.sum()),
        "mae": float(err.mean()),
        "median_ape": float(np.median(err / y)),
        "r2_log": float(1 - ((ly - lp) ** 2).sum() / ((ly - ly.mean()) ** 2).sum()),
    }


def annual_error(df, col):
    g = df.groupby("building_id").agg(a=("kwh_per_sqm", "sum"), p=(col, "sum"))
    return float(np.median(np.abs(g["p"] - g["a"]) / g["a"]))


def split_calibration(test):
    test = test.sort_values(["building_id", "date"])
    rank = test.groupby("building_id").cumcount()
    return test[rank < CALIBRATION_DAYS], test[rank >= CALIBRATION_DAYS].copy()


def bill_scale(calib, rest, col):
    """Rescale predictions so they match the building's first 30 days (its 'bill')."""
    f = calib.groupby("building_id")["kwh_per_sqm"].sum() / calib.groupby("building_id")[col].sum()
    return rest[col] * rest["building_id"].map(f)


def predict_fold(train, test):
    train = add_shape(train)
    model = make_model().fit(train[P.FEATURES], train[SHAPE])
    priors = level_priors(train)

    test = test.copy()
    shape = model.predict(test[P.FEATURES])
    test["model"] = np.exp(shape + test["category"].map(priors[0.5]).astype(float).to_numpy())
    # Is each test building's true level inside its category's 10th-90th percentile range?
    lv = test.groupby("building_id").agg(c=("category", "first"), y=(P.TARGET, "mean"))
    lo = lv["c"].map(priors[0.1]).astype(float)
    hi = lv["c"].map(priors[0.9]).astype(float)
    test["level_in_range"] = test["building_id"].map((lv["y"] >= lo) & (lv["y"] <= hi))

    med_cat = train.groupby("category", observed=True)["kwh_per_sqm"].median()
    test["base_cat"] = test["category"].map(med_cat).astype(float)
    cm = train.groupby([train["category"].astype(str), "month"])["kwh_per_sqm"].median()
    test["base_cat_month"] = cm.reindex(
        pd.MultiIndex.from_arrays([test["category"].astype(str), test["month"]])).to_numpy()

    calib, rest = split_calibration(test)
    rest["bill_flat"] = rest["building_id"].map(calib.groupby("building_id")["kwh_per_sqm"].mean())
    rest["bill_cat_month"] = bill_scale(calib, rest, "base_cat_month")
    rest["bill_model"] = bill_scale(calib, rest, "model")
    return test, rest


def cross_validate(df, group_col, label):
    print(f"\n--- unseen {label}: {N_FOLDS}-fold CV grouped by {group_col} ---")
    tests, rests = [], []
    for k, (tr, te) in enumerate(GroupKFold(n_splits=N_FOLDS).split(df, groups=df[group_col])):
        t0 = time.time()
        test, rest = predict_fold(df.iloc[tr], df.iloc[te])
        tests.append(test)
        rests.append(rest)
        print(f"fold {k}: test {test['building_id'].nunique()} buildings, {time.time() - t0:.0f}s")
    test = pd.concat(tests).dropna(subset=["base_cat_month"])
    rest = pd.concat(rests).dropna(subset=["bill_cat_month"])

    y, yr = test["kwh_per_sqm"].to_numpy(), rest["kwh_per_sqm"].to_numpy()
    res = {"no_bill": {}, "with_30day_bill": {}}
    for col in ["base_cat", "base_cat_month", "model"]:
        res["no_bill"][col] = scores(y, test[col].to_numpy())
        res["no_bill"][col]["annual_median_ape"] = annual_error(test, col)
    res["no_bill"]["range_p10_p90_coverage"] = float(
        test.drop_duplicates("building_id")["level_in_range"].mean())
    for col in ["bill_flat", "bill_cat_month", "bill_model"]:
        res["with_30day_bill"][col] = scores(yr, rest[col].to_numpy())
        res["with_30day_bill"][col]["annual_median_ape"] = annual_error(rest, col)

    # Error band for the bill mode: 10th/90th percentile of actual / predicted,
    # per category, from unseen buildings. The app multiplies the forecast by these.
    rest["ratio"] = rest["kwh_per_sqm"] / rest["bill_model"]
    per_cat = {}
    for cat, g in rest.groupby("category", observed=True):
        gy = g["kwh_per_sqm"].to_numpy()
        lo, hi = g["ratio"].quantile([0.1, 0.9])
        per_cat[cat] = {"buildings": int(g["building_id"].nunique()),
                        **{c: scores(gy, g[c].to_numpy())["wape"]
                           for c in ["bill_flat", "bill_cat_month", "bill_model"]},
                        "ratio_p10": float(lo), "ratio_p90": float(hi)}
    res["per_category_with_bill"] = per_cat
    return res


BILL_DAYS, HORIZON, READ_BLEND = 30, 14, 0.5


def recent_shape(window, s_col="s"):
    """Level factor and the building's own weekday pattern, learned from recent days."""
    k = window["kwh_per_sqm"].sum() / window[s_col].sum()
    r = (window["kwh_per_sqm"] / (window[s_col] * k)).groupby(window.index.dayofweek).agg(["mean", "size"])
    corr = (1 + (r["mean"] - 1) * r["size"] / (r["size"] + 2)).reindex(range(7)).fillna(1.0)
    return k, corr


def realistic_eval(df):
    """How the app is used: the 30 days just before a date (as a bill, or as daily readings)
    predict the next 14 days. Rolling dates every 28 days, unseen buildings only."""
    print(f"\n--- realistic use: {BILL_DAYS}-day history -> next {HORIZON} days, unseen buildings ---")
    df = add_shape(df)
    df["s"] = np.nan
    for tr, te in GroupKFold(n_splits=N_FOLDS).split(df, groups=df["building_id"]):
        m = make_model().fit(df.iloc[tr][P.FEATURES], df.iloc[tr][SHAPE])
        df.loc[df.index[te], "s"] = np.exp(m.predict(df.iloc[te][P.FEATURES]))
    parts = []
    for b, g in df.groupby("building_id", sort=False):
        g = g.set_index("date").sort_index()
        for D in pd.date_range(g.index.min() + pd.Timedelta(days=BILL_DAYS), g.index.max() - pd.Timedelta(days=HORIZON - 1), freq="28D"):
            w = g.loc[D - pd.Timedelta(days=BILL_DAYS): D - pd.Timedelta(days=1)]
            f = g.loc[D: D + pd.Timedelta(days=HORIZON - 1)]
            if len(w) < 20 or len(f) < 10:
                continue
            k, corr = recent_shape(w)
            bill = f["s"].to_numpy() * k
            model_r = bill * corr.reindex(f.index.dayofweek).to_numpy()
            back = pd.to_timedelta(7 * ((f.index - D).days // 7 + 1), unit="D")   # last week BEFORE D only
            naive = (g["kwh_per_sqm"].reindex(f.index - back) * f["s"].to_numpy() / g["s"].reindex(f.index - back)).to_numpy()
            readings = np.where(np.isnan(naive), model_r, READ_BLEND * model_r + (1 - READ_BLEND) * naive)
            parts.append(pd.DataFrame({"b": b, "cat": g["category"].iloc[0], "o": D, "h": (f.index - D).days,
                                       "y": f["kwh_per_sqm"].to_numpy(), "flat": w["kwh_per_sqm"].mean(),
                                       "bill": bill, "readings": readings}))
    R = pd.concat(parts, ignore_index=True)
    out = {"buildings": int(R["b"].nunique()), "forecast_days": len(R)}
    for c in ["flat", "bill", "readings"]:
        wk = R[R["h"] < 7].groupby(["b", "o"]).agg(a=("y", "sum"), p=(c, "sum"))
        out[c] = {"wape": float(np.abs(R["y"] - R[c]).sum() / R["y"].sum()),
                  "week_total_median_ape": float(np.median(np.abs(wk["p"] - wk["a"]) / wk["a"]))}
        print(f"  {c:9s} daily WAPE {out[c]['wape']:6.1%}   7-day total median error {out[c]['week_total_median_ape']:6.1%}")
    bands = {}
    for cat, g in R.groupby("cat"):
        bands[cat] = {m: [float(v) for v in (g["y"] / g[m]).quantile([0.1, 0.9])] for m in ("bill", "readings")}
        bands[cat]["wape"] = {m: float(np.abs(g["y"] - g[m]).sum() / g["y"].sum()) for m in ("flat", "bill", "readings")}
        bands[cat]["buildings"] = int(g["b"].nunique())
    out["per_category"] = bands
    return out


def print_results(res):
    nb, wb = res["no_bill"], res["with_30day_bill"]
    print(f"\n{'WITHOUT a bill':34s} {'WAPE':>7s} {'R2(log)':>8s} {'annual err':>11s}")
    for label, k in [("category median", "base_cat"), ("category x month median", "base_cat_month"),
                     ("model (category level x shape)", "model")]:
        print(f"  {label:32s} {nb[k]['wape']:7.1%} {nb[k]['r2_log']:8.3f} {nb[k]['annual_median_ape']:11.1%}")
    print(f"  buildings inside the shown 10-90% range: {nb['range_p10_p90_coverage']:.0%} (target 80%)")
    print(f"{'WITH a 30-day bill':34s}")
    for label, k in [("repeat 30-day average", "bill_flat"), ("bill x category-month profile", "bill_cat_month"),
                     ("bill x model shape", "bill_model")]:
        print(f"  {label:32s} {wb[k]['wape']:7.1%} {wb[k]['r2_log']:8.3f} {wb[k]['annual_median_ape']:11.1%}")
    print(f"\n{'with bill, WAPE by category':26s} {'bldg':>5s} {'flat':>7s} {'profile':>8s} {'model':>7s}")
    for cat, r in sorted(res["per_category_with_bill"].items(), key=lambda x: -x[1]["buildings"]):
        print(f"  {cat:24s} {r['buildings']:5d} {r['bill_flat']:7.1%} {r['bill_cat_month']:8.1%} {r['bill_model']:7.1%}")


def main():
    if not os.path.exists(DATA):
        sys.exit(f"Missing {DATA}\nRun build_daily.py first.")
    print("loading", DATA)
    df = P.clean(pd.read_parquet(DATA)).reset_index(drop=True)

    metrics = {"model_version": MODEL_VERSION, "trained_on": str(date.today()),
               "rows": len(df), "buildings": int(df["building_id"].nunique()),
               "sites": int(df["site_id"].nunique()), "features": P.FEATURES,
               "calibration_days": CALIBRATION_DAYS}

    metrics["cv_unseen_buildings"] = r = cross_validate(df, "building_id", "buildings")
    print_results(r)
    metrics["cv_unseen_sites"] = r = cross_validate(df, "site_id", "sites")
    print_results(r)
    metrics["realistic_use"] = real = realistic_eval(df)

    print("\n--- final model on all data ---")
    full = add_shape(df)
    model = make_model().fit(full[P.FEATURES], full[SHAPE])
    priors = level_priors(full)

    numeric = [f for f in P.FEATURES if f not in P.CATEGORICAL]
    bundle = {
        "model": model,
        "version": MODEL_VERSION,
        "features": P.FEATURES,
        "categories": P.CATEGORIES,
        "predicts": "shape = log(kWh/m2/day) - building mean log(kWh/m2/day)",
        # exp(level) = typical kWh/m2/day for a building of this category, p10/p50/p90
        "level_priors": {c: {str(q): float(v) for q, v in row.items()} for c, row in priors.iterrows()},
        "input_ranges": {f: [float(df[f].quantile(0.005)), float(df[f].quantile(0.995))] for f in numeric},
        "sqm_range_by_category": {c: [float(g["sqm"].min()), float(g["sqm"].max())]
                                  for c, g in df.groupby("category", observed=True)},
        "buildings_per_category": {c: int(g["building_id"].nunique())
                                   for c, g in df.groupby("category", observed=True)},
        # forecast x [p10, p90] gives an 80% range; from the realistic-use evaluation on unseen buildings
        "bill_error_band": {c: v["bill"] for c, v in real["per_category"].items()},
        "readings_error_band": {c: v["readings"] for c, v in real["per_category"].items()},
        "bill_wape_by_category": {c: v["wape"]["bill"] for c, v in real["per_category"].items()},
        "readings_wape_by_category": {c: v["wape"]["readings"] for c, v in real["per_category"].items()},
        "readings_blend": READ_BLEND,
        "trained_on": str(date.today()),
    }
    os.makedirs(os.path.dirname(MODEL_OUT), exist_ok=True)
    joblib.dump(bundle, MODEL_OUT, compress=3)
    os.makedirs(os.path.dirname(METRICS_OUT), exist_ok=True)
    with open(METRICS_OUT, "w") as f:
        json.dump(metrics, f, indent=2)
    print(f"saved {MODEL_OUT} ({os.path.getsize(MODEL_OUT) / 1e6:.1f} MB)")
    print(f"saved {METRICS_OUT}")


if __name__ == "__main__":
    main()
