"""
Forecasts for homes (flats and houses), trained on Indian homes (ml/homes/train_home.py).

LEVEL x SHAPE, like the building model:
  level  from the person's bill or readings (kWh a day over that period), or, without them, the
         typical day for homes of the same type in that season;
  shape  how each forecast day moves around the level, from the weather compared with the
         reference period (the bill's period, or the 30 days before the forecast) and the weekday.
The home's type comes from what it has: any AC -> "ac"; a geyser but no AC -> "water_heater";
otherwise "basic". These are the three groups the training homes were recorded in.
"""
import datetime as dt
import json
import os

import joblib
import numpy as np
import pandas as pd

from .predictor import humidity

SEASON = {12: "winter", 1: "winter", 2: "winter", 3: "summer", 4: "summer", 5: "summer", 6: "summer",
          7: "monsoon", 8: "monsoon", 9: "monsoon", 10: "monsoon", 11: "winter"}
HEATER_KW = 2.0
TYPE_LABEL = {"basic": "a home without AC or geyser", "water_heater": "a home with a geyser",
              "ac": "a home with AC"}


def home_type(ac: int, geyser: int) -> str:
    return "ac" if ac > 0 else "water_heater" if geyser > 0 else "basic"


class HomeModel:
    def __init__(self, path: str, hourly_path: str | None = None):
        b = joblib.load(path)
        self.version, self.model, self.features = b["version"], b["model"], b["features"]
        self.weather, self.comfort_c = b["weather"], b["comfort_c"]
        self.typical, self.bands = b["typical"], b["bands"]
        self.hourly = json.load(open(hourly_path))["types"] if hourly_path and os.path.exists(hourly_path) else {}

    def _ratio(self, htype: str, w: pd.DataFrame, ref: pd.DataFrame) -> np.ndarray:
        idx = pd.DatetimeIndex(w.index)
        x = pd.DataFrame({"dow": idx.dayofweek, "month": idx.month})
        for t in ["basic", "water_heater", "ac", "unknown"]:
            x[f"is_{t}"] = int(htype == t)
        if self.weather:
            cdd = (w["temp_mean"] - self.comfort_c).clip(lower=0).to_numpy()
            ref_cdd = (ref["temp_mean"] - self.comfort_c).clip(lower=0).mean()
            for c in ["temp_max", "temp_mean", "dew_mean"]:
                x[c] = w[c].to_numpy()
                x[f"{c}_d"] = w[c].to_numpy() - ref[c].mean()
            x["cdd"], x["cdd_d"] = cdd, cdd - ref_cdd
        return np.exp(self.model.predict(x[self.features]))

    def forecast(self, htype: str, weather: pd.DataFrame, ref_weather: pd.DataFrame,
                 bill_kwh: float | None = None, bill_days: int | None = None, readings=None,
                 heaters: int = 0) -> dict:
        ratio = self._ratio(htype, weather, ref_weather)
        warnings = []
        if readings is not None:
            level, mode, band = float(np.mean(readings)), "readings", self.bands["bill"]
        elif bill_kwh is not None:
            level, mode, band = bill_kwh / bill_days, "bill", self.bands["bill"]
        else:
            season = SEASON[pd.Timestamp(weather.index[0]).month]
            lv = self.typical.get(htype, {}).get(season) or self.typical["basic"][season]
            level, mode, band = lv["p50"], "typical", self.bands["typical"]
            warnings.append(f"No bill given: this is the typical use of {TYPE_LABEL[htype]} in this season. "
                            "Homes differ a lot, so add a recent bill for a forecast of your home.")
        if level > 40:
            warnings.append(f"That is about {level:,.0f} units a day, a lot for one home. Check the bill's units and dates.")
        elif mode != "typical" and level < 0.5:
            warnings.append(f"That is only {level:.2f} units a day. Even a fridge alone uses about 1 unit a day, "
                            "so check the units and dates (unless the home was empty).")
        mid = level * ratio
        low, high = mid * band[0], mid * band[1]
        # a room heater: not in the training homes' labels, so added from its power and the cold.
        # 2 kW each, for up to 4 hours on days averaging 10 °C or colder, none above 18 °C.
        heat = np.zeros(len(mid))
        if heaters:
            hours = 4 * np.clip((18 - weather["temp_mean"].to_numpy()) / 8, 0, 1)
            heat = heaters * HEATER_KW * hours
            mid, low, high = mid + heat, low + heat, high + heat
            if heat.sum() > 0:
                warnings.append(f"Includes about {heat.sum():,.0f} units for your room heater on the colder days.")
        days = [{
            "date": pd.Timestamp(d).date().isoformat(), "kwh": round(float(m), 1), "low": round(float(lo), 1),
            "high": round(float(hi), 1), "temp_mean": round(float(t), 1), "temp_min": round(float(tn), 1),
            "temp_max": round(float(tx), 1), "humidity": round(float(rh)),
        } for d, m, lo, hi, t, tn, tx, rh in zip(weather.index, mid, low, high, weather["temp_mean"], weather["temp_min"],
                                                  weather["temp_max"], humidity(weather["temp_mean"].to_numpy(), weather["dew_mean"].to_numpy()))]
        return {
            "model_version": self.version, "category": "Home", "home_type": htype, "mode": mode,
            "confidence": "normal", "days": days,
            "total_kwh": round(float(mid.sum()), 1),
            "total_low": round(float(low.sum()), 1), "total_high": round(float(high.sum()), 1),
            "warnings": warnings, "hourly": self.hourly.get(htype), "heater_kwh": round(float(heat.sum()), 1),
        }
