"""
Cleaning rules and feature definitions for the non-residential (BDG2) model.

Imported by train.py, and later by the web app, so training and prediction
always use exactly the same categories and features.
"""
import numpy as np
import pandas as pd

# BDG2 primary use -> category shown to users.
# Small types are merged so every category has enough buildings to evaluate.
CATEGORY_MAP = {
    "Education": "Education",
    "Office": "Office",
    "Entertainment/public assembly": "Recreation & assembly",
    "Public services": "Public services",
    "Lodging/residential": "Lodging & dormitory",
    "Healthcare": "Healthcare",
    "Retail": "Retail & food",
    "Food sales and service": "Retail & food",
    "Manufacturing/industrial": "Industrial & storage",
    "Warehouse/storage": "Industrial & storage",
    "Technology/science": "Other",
    "Services": "Other",
    "Religious worship": "Other",
    "Other": "Other",
    # Excluded: not a building a user would forecast, and very unusual profiles.
    "Utility": None,
    "Parking": None,
}
CATEGORIES = sorted({v for v in CATEGORY_MAP.values() if v})

# Building-level sanity limits on median annual electricity use (kWh per m2 per year).
# Below 10 usually means a partial meter or a wrong floor area; above 2000 is beyond
# even laboratories and is more likely a data error.
EUI_MIN, EUI_MAX = 10.0, 2000.0

# Day-level limits relative to the building's own median day:
# near-zero days are meter outages, extreme spikes are glitches.
DAY_RATIO_MIN, DAY_RATIO_MAX = 0.1, 5.0

HDD_CDD_BASE_C = 18.0

# Features the web app can supply. Weather will come from a weather API for the
# user's city, so the user only enters building details and a date.
FEATURES = [
    "category",        # one of CATEGORIES
    "log_sqm",         # log of floor area in m2
    "yearbuilt",       # optional (NaN allowed)
    "temp_mean", "temp_min", "temp_max", "dew_mean", "hdd", "cdd",
    "dow", "month", "is_weekend",
]
CATEGORICAL = ["category"]
TARGET = "log_kwh_per_sqm"


def clean(df, verbose=True):
    """Apply category mapping and the sanity rules. Returns a new DataFrame."""
    log = print if verbose else (lambda *a, **k: None)
    n0, b0 = len(df), df["building_id"].nunique()

    df = df.copy()
    df["category"] = df["primaryspaceusage"].map(CATEGORY_MAP)
    df = df[df["category"].notna()]
    log(f"drop Utility/Parking:          {b0 - df['building_id'].nunique():4d} buildings")

    eui = df.groupby("building_id")["kwh_per_sqm"].transform("median") * 365
    b1 = df["building_id"].nunique()
    df = df[(eui >= EUI_MIN) & (eui <= EUI_MAX)]
    log(f"drop implausible annual use:   {b1 - df['building_id'].nunique():4d} buildings "
        f"(outside {EUI_MIN:.0f}-{EUI_MAX:.0f} kWh/m2/yr)")

    ratio = df["kwh"] / df.groupby("building_id")["kwh"].transform("median")
    n1 = len(df)
    df = df[(ratio >= DAY_RATIO_MIN) & (ratio <= DAY_RATIO_MAX)]
    log(f"drop outage/spike days:        {n1 - len(df):,} days "
        f"(outside {DAY_RATIO_MIN}x-{DAY_RATIO_MAX}x of building median)")

    df = df.dropna(subset=["temp_mean"])
    log(f"kept {len(df):,} of {n0:,} days, {df['building_id'].nunique()} of {b0} buildings")
    return add_features(df)


def add_features(df):
    """Derive model inputs. Works on training data and on a single web request."""
    df = df.copy()
    df["log_sqm"] = np.log(df["sqm"].astype("float64"))
    if "hdd" not in df:
        df["hdd"] = (HDD_CDD_BASE_C - df["temp_mean"]).clip(lower=0)
    if "cdd" not in df:
        df["cdd"] = (df["temp_mean"] - HDD_CDD_BASE_C).clip(lower=0)
    if "yearbuilt" not in df:
        df["yearbuilt"] = np.nan
    df["category"] = pd.Categorical(df["category"], categories=CATEGORIES)
    if "kwh_per_sqm" in df:
        df[TARGET] = np.log(df["kwh_per_sqm"].astype("float64"))
    return df
