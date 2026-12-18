"""
Serves the non-residential model: prediction = LEVEL x SHAPE (see docs/model_card_nonresidential.md).

Uses the same feature code as training (ml/nonresidential/prepare.py), so training
and serving can never drift apart.
"""
import hashlib
import json
import os
import sys

import joblib
import numpy as np
import pandas as pd

from .config import REPO

if REPO not in sys.path:
    sys.path.insert(0, REPO)
from ml.nonresidential import prepare as P  # noqa: E402

LOW_CONFIDENCE_MIN_BUILDINGS = 30
LOW_CONFIDENCE_MAX_WAPE = 0.17   # realistic-use daily error with a bill

DESCRIPTIONS = {
    "Education": "Schools, colleges, university buildings",
    "Office": "Office buildings",
    "Recreation & assembly": "Gyms, stadiums, museums, theatres, community centres",
    "Public services": "Libraries, fire and police stations, public halls",
    "Lodging & dormitory": "Dormitories, residence halls, hotels",
    "Healthcare": "Clinics and hospital support buildings",
    "Retail & food": "Shops, restaurants, dining halls",
    "Industrial & storage": "Workshops, light industry, warehouses",
    "Other": "Labs, maintenance garages, places of worship and other types",
}

WEATHER_LABELS = {"temp_mean": "average temperature", "temp_max": "maximum temperature",
                  "temp_min": "minimum temperature", "dew_mean": "dew point"}


def humidity(temp_c, dew_c):
    """Relative humidity (%) from temperature and dew point (Magnus formula)."""
    a, b = 17.625, 243.04
    rh = 100 * np.exp(a * dew_c / (b + dew_c)) / np.exp(a * temp_c / (b + temp_c))
    return np.clip(rh, 0, 100)


class Predictor:
    def __init__(self, path: str, expected_sha256: str | None = None):
        # joblib files can run code when loaded, so only our own trained file is ever loaded,
        # and its hash can be pinned with MODEL_SHA256.
        if expected_sha256:
            with open(path, "rb") as f:
                actual = hashlib.sha256(f.read()).hexdigest()
            if actual != expected_sha256.lower():
                raise RuntimeError("Model file hash does not match MODEL_SHA256. Refusing to load.")
        b = joblib.load(path)
        self.model = b["model"]
        self.version = b["version"]
        self.features = b["features"]
        self.categories = b["categories"]
        self.level = b["level_priors"]
        self.ranges = b["input_ranges"]
        self.sqm_range = b["sqm_range_by_category"]
        self.n_buildings = b["buildings_per_category"]
        self.band = b["bill_error_band"]
        self.bill_wape = b["bill_wape_by_category"]
        self.read_band = b["readings_error_band"]
        self.read_wape = b["readings_wape_by_category"]
        self.blend = b["readings_blend"]
        hp = os.path.join(os.path.dirname(path), "hourly_profiles.json")   # plain JSON, safe to load
        self.hourly = json.load(open(hp))["categories"] if os.path.exists(hp) else {}

    # ---------- public info ----------
    def confidence(self, cat: str) -> str:
        low = self.n_buildings[cat] < LOW_CONFIDENCE_MIN_BUILDINGS or self.bill_wape[cat] > LOW_CONFIDENCE_MAX_WAPE
        return "low" if low else "normal"

    def meta(self) -> dict:
        return {
            "model_version": self.version,
            "categories": [{
                "name": c, "description": DESCRIPTIONS.get(c, ""), "buildings": self.n_buildings[c],
                "confidence": self.confidence(c),
                "floor_area_m2": [round(v) for v in self.sqm_range[c]],
                "error_with_bill": round(self.bill_wape[c], 3),
                "error_with_readings": round(self.read_wape[c], 3),
            } for c in self.categories],
            "not_covered": ["Private houses", "Shopping malls", "Buildings outside North America and Europe "
                            "are not in the training data. Tested on seven Indian campus buildings (IIIT-Delhi): "
                            "about 15% daily error with a bill."],
        }

    # ---------- prediction ----------
    def _shape(self, category: str, sqm: float, year_built: int | None, weather: pd.DataFrame) -> np.ndarray:
        dates = pd.to_datetime(pd.Series(weather.index))
        X = pd.DataFrame({
            "category": category, "sqm": float(sqm),
            "yearbuilt": float(year_built) if year_built else np.nan,
            "temp_mean": weather["temp_mean"].to_numpy(), "temp_min": weather["temp_min"].to_numpy(),
            "temp_max": weather["temp_max"].to_numpy(), "dew_mean": weather["dew_mean"].to_numpy(),
            "dow": dates.dt.dayofweek.to_numpy(), "month": dates.dt.month.to_numpy(),
        })
        X["is_weekend"] = (X["dow"] >= 5).astype("int8")
        X = P.add_features(X)
        return self.model.predict(X[self.features])

    def _warnings(self, category, sqm, year_built, weather) -> list[str]:
        w = []
        for f, label in WEATHER_LABELS.items():
            lo, hi = self.ranges[f]
            if weather[f].max() > hi:
                w.append(f"The {label} reaches {weather[f].max():.0f}°C, above the training data "
                         f"(up to {hi:.0f}°C). The weather effect is extrapolated, so treat it with caution.")
            if weather[f].min() < lo:
                w.append(f"The {label} drops to {weather[f].min():.0f}°C, below the training data "
                         f"(down to {lo:.0f}°C). The weather effect is extrapolated, so treat it with caution.")
        smin, smax = self.sqm_range[category]
        if not smin <= sqm <= smax:
            w.append(f"{sqm:,.0f} m² is outside the sizes seen for {category} ({smin:,.0f}–{smax:,.0f} m²).")
        if year_built:
            lo, hi = self.ranges["yearbuilt"]
            if not lo <= year_built <= hi:
                w.append(f"Year built {year_built} is outside the training range ({lo:.0f}–{hi:.0f}).")
        if self.confidence(category) == "low":
            w.append(f"Low confidence: '{category}' has few buildings in the training data "
                     f"({self.n_buildings[category]}) or a high typical error.")
        return w

    def plan(self, category, sqm, year_built, year_weather) -> dict:
        """Yearly estimate for a planned building: typical level x last year's daily weather."""
        if category not in self.categories:
            raise ValueError("unknown category")
        shape = np.exp(self._shape(category, sqm, year_built, year_weather))
        lv = self.level[category]
        days = pd.DataFrame({"month": pd.to_datetime(pd.Series(year_weather.index)).dt.month.to_numpy(),
                             "mid": shape * sqm * np.exp(lv["0.5"]),
                             "low": shape * sqm * np.exp(lv["0.1"]),
                             "high": shape * sqm * np.exp(lv["0.9"]),
                             "temp": year_weather["temp_mean"].to_numpy(),
                             "rh": humidity(year_weather["temp_mean"].to_numpy(), year_weather["dew_mean"].to_numpy())})
        m = days.groupby("month").agg(mid=("mid", "sum"), low=("low", "sum"), high=("high", "sum"),
                                      temp=("temp", "mean"), rh=("rh", "mean")).reindex(range(1, 13))
        months = [{"month": int(i), "kwh": round(float(r.mid)), "low": round(float(r.low)),
                   "high": round(float(r.high)), "temp_mean": round(float(r.temp), 1),
                   "humidity": round(float(r.rh))} for i, r in m.iterrows()]
        total = float(days["mid"].sum())
        warnings = self._warnings(category, sqm, year_built, year_weather)
        warnings.append("This is a typical range for a new building of this type and size. Real buildings of the "
                        "same type differ a lot, so plan for the whole range, not only the middle figure.")
        return {
            "model_version": self.version, "category": category, "mode": "plan",
            "confidence": self.confidence(category), "months": months,
            "total_kwh": round(total), "total_low": round(float(days["low"].sum())),
            "total_high": round(float(days["high"].sum())),
            "kwh_per_m2_year": round(total / sqm, 1),
            "weather_period": [str(year_weather.index[0]), str(year_weather.index[-1])],
            "warnings": warnings,
            "hourly": self.hourly.get(category),
        }

    def typical_yearly_per_m2(self, category) -> dict:
        """Typical yearly kWh per m2 for a category (10th, 50th, 90th percentile building)."""
        lv = self.level[category]
        return {k: float(np.exp(lv[q]) * 365) for k, q in (("p10", "0.1"), ("p50", "0.5"), ("p90", "0.9"))}

    def _readings(self, category, sqm, year_built, shape, weather, readings, readings_weather):
        """Daily readings: level + this building's own weekday pattern + last week's values,
        each adjusted for weather. Same method as the realistic evaluation in train.py."""
        r_shape = np.exp(self._shape(category, sqm, year_built, readings_weather)) * sqm
        kwh = np.asarray(readings, dtype=float)
        k = kwh.sum() / r_shape.sum()
        rdates = pd.to_datetime(pd.Series(readings_weather.index))
        ratio = pd.Series(kwh / (r_shape * k)).groupby(rdates.dt.dayofweek.to_numpy()).agg(["mean", "size"])
        corr = (1 + (ratio["mean"] - 1) * ratio["size"] / (ratio["size"] + 2)).reindex(range(7)).fillna(1.0)
        fdow = pd.to_datetime(pd.Series(weather.index)).dt.dayofweek.to_numpy()
        model_r = shape * sqm * k * corr.reindex(fdow).to_numpy()
        # the most recent reading on the same weekday, adjusted for weather
        last = pd.DataFrame({"dow": rdates.dt.dayofweek.to_numpy(), "kwh": kwh, "s": r_shape}).groupby("dow").last()
        naive = np.array([last.at[d, "kwh"] * (shape[i] * sqm) / last.at[d, "s"] if d in last.index else np.nan
                          for i, d in enumerate(fdow)])
        return np.where(np.isnan(naive), model_r, self.blend * model_r + (1 - self.blend) * naive)

    def forecast(self, category, sqm, year_built, weather, bill_kwh=None, bill_weather=None,
                 readings=None, readings_weather=None) -> dict:
        if category not in self.categories:
            raise ValueError("unknown category")
        shape = np.exp(self._shape(category, sqm, year_built, weather))
        warnings = self._warnings(category, sqm, year_built, weather)

        if readings is not None:
            mid = self._readings(category, sqm, year_built, shape, weather, readings, readings_weather)
            lo_mult, hi_mult = self.read_band[category]
            low, high = mid * lo_mult, mid * hi_mult
            mode = "readings"
            yearly = float(np.mean(readings)) / sqm * 365
            if not P.EUI_MIN <= yearly <= P.EUI_MAX:
                warnings.append(f"Your readings work out to {yearly:,.0f} kWh per m² per year, which is unusual "
                                f"for buildings in our data ({P.EUI_MIN:.0f}–{P.EUI_MAX:.0f}). "
                                "Check the readings and floor area.")
        elif bill_kwh is not None:
            bill_shape = np.exp(self._shape(category, sqm, year_built, bill_weather))
            factor = bill_kwh / (bill_shape.sum() * sqm)            # kWh/m2 level that reproduces the bill
            mid = shape * sqm * factor
            lo_mult, hi_mult = self.band[category]
            low, high = mid * lo_mult, mid * hi_mult
            mode = "bill"
            yearly = bill_kwh / len(bill_weather) / sqm * 365
            if not P.EUI_MIN <= yearly <= P.EUI_MAX:
                warnings.append(f"Your bill works out to {yearly:,.0f} kWh per m² per year, which is unusual "
                                f"for buildings in our data ({P.EUI_MIN:.0f}–{P.EUI_MAX:.0f}). "
                                "Check the kWh figure and floor area.")
        else:
            lv = self.level[category]
            mid = shape * sqm * np.exp(lv["0.5"])
            low, high = shape * sqm * np.exp(lv["0.1"]), shape * sqm * np.exp(lv["0.9"])
            mode = "typical"
            warnings.append("No bill given: this is a typical range for this building type. Similar buildings "
                            "vary a lot, so add a recent bill for a forecast of your building.")

        days = [{
            "date": d.isoformat(), "kwh": round(float(m), 1), "low": round(float(lo), 1),
            "high": round(float(hi), 1), "temp_mean": round(float(t), 1),
            "temp_min": round(float(tn), 1), "temp_max": round(float(tx), 1), "humidity": round(float(rh)),
        } for d, m, lo, hi, t, tn, tx, rh in zip(weather.index, mid, low, high, weather["temp_mean"],
                                                  weather["temp_min"], weather["temp_max"],
                                                  humidity(weather["temp_mean"].to_numpy(), weather["dew_mean"].to_numpy()))]
        return {
            "model_version": self.version, "category": category, "mode": mode,
            "confidence": self.confidence(category), "days": days,
            "total_kwh": round(float(mid.sum()), 1),
            # Day-level ranges are not added up: errors on nearby days are correlated, so the
            # total's range is the same relative width as a typical day's.
            "total_low": round(float(low.sum()), 1), "total_high": round(float(high.sum()), 1),
            "warnings": warnings,
            "hourly": self.hourly.get(category),
        }
