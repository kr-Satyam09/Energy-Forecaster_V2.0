"""
Problem statement #23, done properly on real campus data (I-BLEND, IIIT-Delhi, 2014-2017):
predict a building's electricity from the time of day, the students present, the temperature and
the calendar, with cleaning, normalisation, EDA, PCA, forward and backward feature selection, and
an honest evaluation against simple baselines.

The question that matters for the app: does knowing how many students are present make the
forecast better, and by how much? Answered by an ablation (the same model without that input).

Evaluation
  - Time split: learn from Feb 2014 to Jun 2016, test on Jul 2016 to Nov 2017 (the future).
  - Leave one building out: learn from five buildings, test on the sixth (a building never seen),
    knowing only its typical level (as a bill would tell us).
  - Baselines: "same hour last week" and "the building's usual hour" (mean by weekday and hour).
  - Errors: WAPE (total absolute error / total use), MAE in kWh, R²; hourly and summed to days.
  - Ranges: an 80% range (10th to 90th percentile models) should hold the real value 80% of the time.

Outputs (aggregates only; the data itself is never committed):
  models/campus_report.json   everything the "How the model was built" page shows
  models/campus_factors.json  how a building's daily use changes with the share of students present,
                              used by the app's forecasts for colleges, schools and hostels

Run from the repo folder (after build_campus_hourly.py):   python ml/campus/analyse_campus.py
"""
import json
import os
import time

import numpy as np
import pandas as pd
from sklearn.decomposition import PCA
from sklearn.ensemble import HistGradientBoostingRegressor as HGB
from sklearn.linear_model import LinearRegression
from sklearn.preprocessing import StandardScaler

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
DATA = os.path.join(ROOT, "data", "processed", "campus_hourly.parquet")
CLEANING = os.path.join(ROOT, "data", "processed", "campus_cleaning.json")
REPORT = os.path.join(ROOT, "models", "campus_report.json")
FACTORS = os.path.join(ROOT, "models", "campus_factors.json")
SPLIT = pd.Timestamp("2016-07-01")
MIN_HOURS_PER_BUILDING = 2000
SEED = 7

TYPE = {"Academic": "academic", "Library": "library", "Dining": "dining", "Facilities": "facilities",
        "Boys hostel": "hostel", "Girls hostel": "hostel", "Lecture": "academic"}
# Feature "units" as a person would name them; a unit can be several columns.
UNITS = {
    "time of day": ["hour_sin", "hour_cos"],
    "weekend": ["weekend"],
    "working day": ["working_day"],
    "academic activity": ["high_activity"],
    "students present": ["people_ratio"],
    "temperature (mean)": ["temp_mean"],
    "temperature (max)": ["temp_max"],
    "humidity (dew point)": ["dew_mean"],
    "cooling degree-days": ["cdd"],
    "season (month)": ["month_sin", "month_cos"],
    "building type": ["t_library", "t_dining", "t_facilities", "t_hostel"],
}
NUMERIC = ["hour_sin", "hour_cos", "weekend", "working_day", "high_activity", "people_ratio",
           "temp_mean", "temp_max", "dew_mean", "cdd", "month_sin", "month_cos"]
ALL = [c for cols in UNITS.values() for c in cols]
RECENT = ["recent_level", "last_week_n"]          # what a bill or recent readings tell us


def wape(y, p):
    return float(np.abs(np.asarray(y) - np.asarray(p)).sum() / np.abs(np.asarray(y)).sum() * 100)


def scores(y, p):
    y, p = np.asarray(y, float), np.asarray(p, float)
    ss = ((y - y.mean()) ** 2).sum()
    return {"wape": round(wape(y, p), 1), "mae": round(float(np.abs(y - p).mean()), 2),
            "r2": round(float(1 - ((y - p) ** 2).sum() / ss), 3)}


def hgb(**kw):
    return HGB(max_iter=kw.pop("max_iter", 300), learning_rate=0.08, max_leaf_nodes=31, min_samples_leaf=40,
               l2_regularization=1.0, random_state=SEED, **kw)


def prepare():
    d = pd.read_parquet(DATA)
    counts = d.groupby("building").size()
    dropped = {b: int(n) for b, n in counts.items() if n < MIN_HOURS_PER_BUILDING}
    d = d[~d["building"].isin(dropped)].copy()
    d["type"] = d["building"].map(TYPE)
    for t in ["library", "dining", "facilities", "hostel"]:
        d[f"t_{t}"] = (d["type"] == t).astype(int)
    d["hour_sin"], d["hour_cos"] = np.sin(2 * np.pi * d["hour"] / 24), np.cos(2 * np.pi * d["hour"] / 24)
    d["month_sin"], d["month_cos"] = np.sin(2 * np.pi * d["month"] / 12), np.cos(2 * np.pi * d["month"] / 12)
    d["weekend"] = (d["dow"] >= 5).astype(int)
    train = d["time"] < SPLIT
    # normalisation learned on the training period only: each building's typical hour and its busiest presence
    scale = d[train].groupby("building")["kwh"].median()
    peak = d[train].groupby("building")["people"].quantile(0.95)
    d["scale"], d["kwh_n"] = d["building"].map(scale), d["kwh"] / d["building"].map(scale)
    d["people_ratio"] = d["people"] / d["building"].map(peak)
    d = d.sort_values(["building", "time"]).reset_index(drop=True)
    # baseline 1: the same hour a week earlier, same building
    prev = d.set_index(["building", "time"])["kwh"]
    key = pd.MultiIndex.from_arrays([d["building"], d["time"] - pd.Timedelta(hours=168)])
    d["last_week"] = prev.reindex(key).to_numpy()
    d["last_week_n"] = d["last_week"] / d["scale"]
    # recent use, as a bill or meter readings would tell us: the last 28 days' average hour, up to yesterday
    rec = []
    for b, g in d.groupby("building", sort=False):
        s_ = g.set_index("time")["kwh_n"]
        r = s_.rolling("28D", min_periods=24 * 7).mean().shift(freq="1D")
        rec.append(r.reindex(g["time"]).to_numpy())
    d["recent_level"] = np.concatenate(rec)
    return d, dropped


def eda(d):
    out = {}
    tr = d[d["time"] < SPLIT]
    # 1. line plot: weekly use and presence for three kinds of building
    weekly = {}
    for b in ["Academic", "Boys hostel", "Dining"]:
        x = d[d["building"] == b].set_index("time")
        day = x["kwh"].resample("1D").sum(min_count=20)
        w = pd.DataFrame({"kwh": day.resample("W-MON").mean(),
                          "people": x["people"].resample("W-MON").mean(),
                          "high": x["high_activity"].resample("W-MON").mean()}).dropna()
        weekly[b] = [{"week": i.strftime("%Y-%m-%d"), "kwh": round(r.kwh, 0), "people": round(r.people, 0),
                      "term": round(r.high, 2)} for i, r in w.iterrows()]
    out["weekly"] = weekly
    # 2. histograms of hourly use (relative to each building's typical hour)
    bins = np.linspace(0, 3, 31)
    out["histogram"] = {"bins": [round(b, 2) for b in bins],
                        "counts": {t: np.histogram(g["kwh_n"].clip(upper=2.999), bins)[0].tolist() for t, g in tr.groupby("type")}}
    # 3. time of day: working term days against holidays and weekends
    prof = {}
    for t, g in tr.groupby("type"):
        busy = g[(g["working_day"] == 1) & (g["high_activity"] == 1)].groupby("hour")["kwh_n"].mean()
        off = g[g["working_day"] == 0].groupby("hour")["kwh_n"].mean()
        prof[t] = {"term_working": [round(v, 3) for v in busy.reindex(range(24)).to_numpy()],
                   "off_days": [round(v, 3) for v in off.reindex(range(24)).to_numpy()]}
    out["hour_profile"] = prof
    # 4. relationships, binned: students present, temperature
    pb = np.round(np.arange(0, 1.31, 0.1), 2)
    tb = np.arange(6, 41, 2.5)
    rel = {"people_bins": pb.tolist(), "temp_bins": tb.tolist(), "people": {}, "temp": {}}
    for t, g in tr.groupby("type"):
        a = g.groupby(pd.cut(g["people_ratio"], np.append(pb, 9), right=False), observed=False)["kwh_n"].agg(["mean", "size"])
        rel["people"][t] = [round(m, 3) if n >= 30 else None for m, n in zip(a["mean"], a["size"])]
        b = g.groupby(pd.cut(g["temp_mean"], np.append(tb, 60), right=False), observed=False)["kwh_n"].agg(["mean", "size"])
        rel["temp"][t] = [round(m, 3) if n >= 30 else None for m, n in zip(b["mean"], b["size"])]
    out["relationships"] = rel
    # 5. correlation heatmap (Pearson), features and the target
    cols = NUMERIC + ["kwh_n"]
    c = tr[cols].corr().round(2)
    out["correlation"] = {"names": cols, "matrix": c.to_numpy().tolist()}
    out["summary"] = {t: {"hours": int(len(g)), "median_kwh_per_hour": round(float(g["kwh"].median()), 1),
                          "median_people": round(float(g["people"].median()), 0)} for t, g in d.groupby("building")}
    return out


def fit_predict(cols, tr, te, model=None):
    m = model or hgb()
    m.fit(tr[cols], tr["kwh_n"])
    return m.predict(te[cols]) * te["scale"].to_numpy()


def selection(tr):
    """Greedy forward and backward selection over feature units, scored on a held-back half-year."""
    fit = tr[tr["time"] < pd.Timestamp("2016-01-01")].sample(30000, random_state=SEED)
    val = tr[tr["time"] >= pd.Timestamp("2016-01-01")]

    def score(units):
        cols = [c for u in units for c in UNITS[u]]
        m = hgb(max_iter=150).fit(fit[cols], fit["kwh_n"])
        return wape(val["kwh"], m.predict(val[cols]) * val["scale"])

    names = list(UNITS)
    fwd, chosen, left = [], [], names[:]
    while left:
        best = min(left, key=lambda u: score(chosen + [u]))
        chosen.append(best); left.remove(best)
        fwd.append({"added": best, "wape": round(score(chosen), 2)})
    bwd, kept = [{"removed": None, "wape": round(score(names), 2)}], names[:]
    while len(kept) > 1:
        worst = min(kept, key=lambda u: score([k for k in kept if k != u]))
        kept.remove(worst)
        bwd.append({"removed": worst, "wape": round(score(kept), 2)})
    return fwd, bwd


def daily_frame(d):
    g = d.groupby(["building", d["time"].dt.normalize().rename("date")])
    day = g.agg(kwh=("kwh", "sum"), hours=("kwh", "size"), people=("people", "mean"), working_day=("working_day", "first"),
                high_activity=("high_activity", "first"), dow=("dow", "first"), temp_mean=("temp_mean", "first"),
                cdd=("cdd", "first"), type=("type", "first")).reset_index()
    day = day[day["hours"] >= 20].copy()
    day["kwh"] = day["kwh"] * 24 / day["hours"]
    tr = day["date"] < SPLIT
    ref = day[tr & (day["working_day"] == 1) & (day["high_activity"] == 1)].groupby("building")
    day["occ_ratio"] = day["people"] / day["building"].map(ref["people"].median())
    day["ratio"] = day["kwh"] / day["building"].map(ref["kwh"].median())
    day["base"] = day["building"].map(ref["kwh"].median())
    day["weekend"] = (day["dow"] >= 5).astype(int)
    for t in ["library", "dining", "facilities", "hostel"]:
        day[f"t_{t}"] = (day["type"] == t).astype(int)
    return day


def main():
    t0 = time.time()
    d, dropped = prepare()
    tr, te = d[d["time"] < SPLIT], d[d["time"] >= SPLIT]
    report = {"data": {"source": "I-BLEND (IIIT-Delhi campus), Rashid, Singh & Singh 2019",
                       "source_url": "https://doi.org/10.6084/m9.figshare.c.3893581.v1",
                       "buildings": sorted(d["building"].unique().tolist()), "hours": int(len(d)),
                       "train": [str(tr["time"].min().date()), str(tr["time"].max().date())],
                       "test": [str(te["time"].min().date()), str(te["time"].max().date())],
                       "dropped_buildings": dropped,
                       "cleaning": json.load(open(CLEANING)) if os.path.exists(CLEANING) else {}}}
    report["eda"] = eda(d)
    print(f"EDA done ({time.time() - t0:.0f}s)")

    # ---- PCA on the standardised numeric features ----
    sc = StandardScaler().fit(tr[NUMERIC])
    pca = PCA(random_state=SEED).fit(sc.transform(tr[NUMERIC]))
    var = pca.explained_variance_ratio_
    k90 = int(np.searchsorted(np.cumsum(var), 0.90) + 1)
    report["pca"] = {"features": NUMERIC, "explained": [round(v, 4) for v in var],
                     "cumulative": [round(v, 4) for v in np.cumsum(var)], "components_for_90pct": k90,
                     "loadings": {f"PC{i + 1}": [round(v, 3) for v in pca.components_[i]] for i in range(3)}}

    # ---- models on the test period ----
    res = {}
    y = te["kwh"].to_numpy()
    ok = te["last_week"].notna().to_numpy()
    res["Same hour last week (baseline)"] = {**scores(y[ok], te["last_week"].to_numpy()[ok]), "note": "hours with last week known"}
    prof = tr.groupby(["building", "dow", "hour"])["kwh"].mean()
    p_prof = prof.reindex(pd.MultiIndex.from_frame(te[["building", "dow", "hour"]])).to_numpy()
    res["Usual hour for the building (baseline)"] = scores(y[~np.isnan(p_prof)], p_prof[~np.isnan(p_prof)])
    lin_cols = ALL
    lsc = StandardScaler().fit(tr[lin_cols])
    lin = LinearRegression().fit(lsc.transform(tr[lin_cols]), tr["kwh_n"])
    res["Linear regression, all features"] = scores(y, lin.predict(lsc.transform(te[lin_cols])) * te["scale"])
    p_all = fit_predict(ALL, tr, te)
    res["Gradient boosting, all features"] = scores(y, p_all)
    ablate = {"without students present": ["people_ratio"], "without the calendar": ["working_day", "high_activity"],
              "without weather": ["temp_mean", "temp_max", "dew_mean", "cdd"], "without time of day": ["hour_sin", "hour_cos"]}
    for name, drop in ablate.items():
        res[f"Gradient boosting, {name}"] = scores(y, fit_predict([c for c in ALL if c not in drop], tr, te))
    p_rec = fit_predict(ALL + RECENT, tr, te)
    res["Gradient boosting, all features + recent use"] = scores(y, p_rec)
    res["Gradient boosting, recent use, without students present"] = scores(y, fit_predict([c for c in ALL if c != "people_ratio"] + RECENT, tr, te))
    pcs_tr = pca.transform(sc.transform(tr[NUMERIC]))[:, :k90]
    pcs_te = pca.transform(sc.transform(te[NUMERIC]))[:, :k90]
    types = ["t_library", "t_dining", "t_facilities", "t_hostel"]
    m = hgb().fit(np.hstack([pcs_tr, tr[types]]), tr["kwh_n"])
    res[f"Gradient boosting on {k90} principal components"] = scores(y, m.predict(np.hstack([pcs_te, te[types]])) * te["scale"])
    print(f"models done ({time.time() - t0:.0f}s)")

    fwd, bwd = selection(tr)
    report["selection"] = {"forward": fwd, "backward": bwd, "scored_on": "Jan-Jun 2016 (held back from Feb 2014-Dec 2015 training)"}
    best_n = int(np.argmin([s["wape"] for s in fwd]) + 1)
    sel_units = [s["added"] for s in fwd[:best_n]]
    sel_cols = [c for u in sel_units for c in UNITS[u]]
    res[f"Gradient boosting, {best_n} features chosen by forward selection"] = scores(y, fit_predict(sel_cols, tr, te))
    report["selection"]["chosen"] = sel_units
    print(f"selection done ({time.time() - t0:.0f}s)")

    # hourly predictions summed to days
    te2 = te.assign(p=p_rec, d=te["time"].dt.normalize())
    day = te2.groupby(["building", "d"]).agg(y=("kwh", "sum"), p=("p", "sum"), n=("kwh", "size"))
    day = day[day["n"] == 24]
    report["results"] = {"hourly": res, "daily_from_hourly": scores(day["y"], day["p"])}

    # ---- leave one building out ----
    lobo = {}
    for b in sorted(d["building"].unique()):
        a, z = d[d["building"] != b], d[d["building"] == b]
        p = fit_predict(ALL, a, z)
        p0 = fit_predict([c for c in ALL if c != "people_ratio"], a, z)
        lobo[b] = {"with_students": round(wape(z["kwh"], p), 1), "without_students": round(wape(z["kwh"], p0), 1),
                   "hours": int(len(z))}
    report["leave_one_building_out"] = lobo
    print(f"leave-one-out done ({time.time() - t0:.0f}s)")

    # ---- 80% ranges: do they hold 80% of real hours? ----
    # quantile models learned up to Dec 2015; Jan-Jun 2016 sets how much wider the range must be
    # (conformalised quantile regression), then the test period checks it
    cols = ALL + RECENT
    fit_, cal = tr[tr["time"] < pd.Timestamp("2016-01-01")], tr[tr["time"] >= pd.Timestamp("2016-01-01")]
    qlo = hgb(loss="quantile", quantile=0.1).fit(fit_[cols], fit_["kwh_n"])
    qhi = hgb(loss="quantile", quantile=0.9).fit(fit_[cols], fit_["kwh_n"])
    sc_cal = np.maximum(qlo.predict(cal[cols]) - cal["kwh_n"], cal["kwh_n"] - qhi.predict(cal[cols]))
    widen = float(np.quantile(sc_cal, min(1.0, 0.8 * (1 + 1 / len(sc_cal)))))
    lo_n, hi_n = qlo.predict(te[cols]), qhi.predict(te[cols])
    yn = te["kwh_n"].to_numpy()
    raw = (yn >= lo_n) & (yn <= hi_n)
    calib = (yn >= lo_n - widen) & (yn <= hi_n + widen)
    bld = te["building"].to_numpy()
    report["ranges"] = {"target": 80, "raw_inside_pct": round(float(raw.mean() * 100), 1),
                        "calibrated_inside_pct": round(float(calib.mean() * 100), 1), "widen_by": round(widen, 3),
                        "by_building": {b: {"raw": round(float(raw[bld == b].mean() * 100), 1), "calibrated": round(float(calib[bld == b].mean() * 100), 1)}
                                        for b in sorted(te["building"].unique())}}

    # ---- daily: how use changes with the share of students present (for the app) ----
    dd = daily_frame(d)
    dtr, dte = dd[dd["date"] < SPLIT], dd[dd["date"] >= SPLIT]
    dcols = ["occ_ratio", "weekend", "working_day", "temp_mean", "cdd", "t_library", "t_dining", "t_facilities", "t_hostel"]
    mono = [1] + [0] * (len(dcols) - 1)                                         # more people never means less use
    dm = hgb(monotonic_cst=mono).fit(dtr[dcols], dtr["ratio"])
    dm0 = hgb().fit(dtr[[c for c in dcols if c != "occ_ratio"]], dtr["ratio"])
    yd = dte["kwh"].to_numpy()
    report["results"]["daily"] = {
        "Flat: the building's usual term day (baseline)": scores(yd, dte["base"]),
        "With students present": scores(yd, dm.predict(dte[dcols]) * dte["base"]),
        "Without students present": scores(yd, dm0.predict(dte[[c for c in dcols if c != "occ_ratio"]]) * dte["base"]),
    }
    grid = np.round(np.arange(0, 1.31, 0.05), 2)
    # the app's method with a bill: last 4 weeks' average day x curve(students today) / curve(students then)
    dd = dd.sort_values(["building", "date"]).copy()
    for col, src in [("base_recent", "kwh"), ("occ_recent", "occ_ratio")]:
        dd[col] = dd.groupby("building")[src].transform(lambda x: x.rolling(28, min_periods=14).mean().shift(1))
    curve_all = {}
    kinds_all = {"academic": ["academic", "library"], "hostel": ["hostel"], "dining": ["dining"], "facilities": ["facilities"]}
    for gname, types_in in kinds_all.items():
        base = dtr[dtr["type"].isin(types_in) & (dtr["working_day"] == 1)]
        ref = float(dm.predict(base[dcols].assign(occ_ratio=1.0)).mean())
        curve_all[gname] = np.array([float(dm.predict(base[dcols].assign(occ_ratio=x)).mean()) / ref for x in grid])
    group_of = {t: g for g, ts in kinds_all.items() for t in ts}
    tst = dd[(dd["date"] >= SPLIT) & dd["base_recent"].notna() & dd["occ_recent"].notna()]
    fac = np.array([np.interp(o, grid, curve_all[group_of[t]]) / np.interp(r, grid, curve_all[group_of[t]])
                    for o, r, t in zip(tst["occ_ratio"].clip(0, 1.3), tst["occ_recent"].clip(0, 1.3), tst["type"])])
    report["results"]["app_method"] = {
        "Last 4 weeks' average day (like a bill)": scores(tst["kwh"], tst["base_recent"]),
        "Last 4 weeks x students present (the app's method)": scores(tst["kwh"], tst["base_recent"] * fac),
        "days": int(len(tst)),
    }
    curves, presets = {}, {}
    kinds = {"academic": ["academic", "library"], "hostel": ["hostel"], "dining": ["dining"]}
    for gname, types_in in kinds.items():
        base = dtr[dtr["type"].isin(types_in) & (dtr["working_day"] == 1)]
        ref = float(dm.predict(base[dcols].assign(occ_ratio=1.0)).mean())
        curves[gname] = [round(float(dm.predict(base[dcols].assign(occ_ratio=x)).mean()) / ref, 3) for x in grid]
        g_all = dd[dd["type"].isin(types_in)]
        presets[gname] = {
            "term": 100,
            "low_activity": int(round(float(g_all[(g_all["working_day"] == 1) & (g_all["high_activity"] == 0)]["occ_ratio"].median()) * 100)),
            "holiday": int(round(float(g_all[g_all["working_day"] == 0]["occ_ratio"].median()) * 100)),
        }
    factors = {"version": "campus-1.0.0", "grid": grid.tolist(), "curves": curves, "presets": presets,
               "source": report["data"]["source"], "source_url": report["data"]["source_url"],
               "note": "Daily use relative to a normal term working day (1.0 at 100% of the usual students present)."}
    report["factors"] = factors
    report["generated_s"] = round(time.time() - t0)
    json.dump(report, open(REPORT, "w"), indent=1)
    json.dump(factors, open(FACTORS, "w"), indent=1)
    print(json.dumps(report["results"], indent=1))
    print(json.dumps(report["leave_one_building_out"], indent=1))
    print("ranges", report["ranges"])
    print("forward", fwd)
    print("backward", bwd)
    print("presets", presets)
    print({g: [curves[g][i] for i in (0, 6, 10, 16, 20, 26)] for g in curves})
    print(f"saved {REPORT} and {FACTORS} in {time.time() - t0:.0f}s")


if __name__ == "__main__":
    main()
