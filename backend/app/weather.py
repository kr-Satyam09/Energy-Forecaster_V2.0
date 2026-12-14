"""
Weather and place search from Open-Meteo (free for non-commercial use, no API key,
data under CC BY 4.0: the site must show "Weather data by Open-Meteo.com").

Hourly values are averaged to daily values the same way the training data was built,
so the model sees the same kind of inputs in production as in training.
Only these two fixed hosts are contacted; user input is sent only as query parameters.
"""
import datetime as dt
import threading
import time

import httpx
import numpy as np
import pandas as pd

FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
GEOCODE_URL = "https://geocoding-api.open-meteo.com/v1/search"
ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"   # past weather, for yearly plans
ARCHIVE_LAG_DAYS = 7    # the archive is a few days behind real time
ATTRIBUTION = "Weather data by Open-Meteo.com (CC BY 4.0)"

MAX_PAST_DAYS = 92      # Open-Meteo forecast API: past_days up to 92
MAX_AHEAD_DAYS = 15     # and up to 16 forecast days including today
MIN_HOURS = 20          # same rule as training: a day needs >= 20 hourly values

_cache: dict = {}
_lock = threading.Lock()
_TTL_S, _MAX_ITEMS = 3600, 512


class WeatherError(Exception):
    pass


def _cached(key, fn):
    now = time.time()
    with _lock:
        hit = _cache.get(key)
        if hit and now - hit[0] < _TTL_S:
            return hit[1]
    value = fn()
    with _lock:
        if len(_cache) >= _MAX_ITEMS:
            _cache.pop(next(iter(_cache)))
        _cache[key] = (now, value)
    return value


def _get(url: str, params: dict, timeout: float) -> dict:
    try:
        r = httpx.get(url, params=params, timeout=timeout, follow_redirects=False)
    except httpx.HTTPError as e:
        raise WeatherError("weather service unreachable") from e
    if r.status_code != 200:
        raise WeatherError(f"weather service returned {r.status_code}")
    return r.json()


def daily_weather(lat: float, lon: float, start: dt.date, end: dt.date, timeout: float = 8.0,
                  url: str = FORECAST_URL) -> pd.DataFrame:
    """Daily temp_mean/min/max and dew_mean (deg C) for start..end inclusive, in local time."""
    if url not in (FORECAST_URL, ARCHIVE_URL):          # only our two fixed weather hosts
        raise ValueError("unknown weather URL")
    key = ("w", url, round(lat, 2), round(lon, 2), start.isoformat(), end.isoformat())

    def fetch():
        data = _get(url, {
            "latitude": round(lat, 4), "longitude": round(lon, 4),
            "hourly": "temperature_2m,dew_point_2m", "timezone": "auto",
            "start_date": start.isoformat(), "end_date": end.isoformat(),
        }, timeout)
        h = data.get("hourly") or {}
        if not h.get("time"):
            raise WeatherError("no hourly data in response")
        df = pd.DataFrame({"time": pd.to_datetime(h["time"]),
                           "t": pd.to_numeric(h.get("temperature_2m"), errors="coerce"),
                           "d": pd.to_numeric(h.get("dew_point_2m"), errors="coerce")})
        df["date"] = df["time"].dt.date
        g = df.groupby("date")
        out = pd.DataFrame({"temp_mean": g["t"].mean(), "temp_min": g["t"].min(), "temp_max": g["t"].max(),
                            "dew_mean": g["d"].mean(), "hours": g["t"].count()})
        out.loc[out["hours"] < MIN_HOURS, ["temp_mean", "temp_min", "temp_max", "dew_mean"]] = np.nan
        return out.drop(columns="hours")

    out = _cached(key, fetch)
    want = pd.date_range(start, end, freq="D").date
    out = out.reindex(want)
    if out["temp_mean"].isna().any():
        raise WeatherError("weather data incomplete for the requested dates")
    return out


def last_year_weather(lat: float, lon: float, timeout: float = 15.0) -> pd.DataFrame:
    """The most recent 365 days of observed daily weather: a realistic year for planning."""
    end = dt.datetime.now(dt.timezone.utc).date() - dt.timedelta(days=ARCHIVE_LAG_DAYS)
    return daily_weather(lat, lon, end - dt.timedelta(days=364), end, timeout, url=ARCHIVE_URL)


def geocode(query: str, timeout: float = 8.0) -> list[dict]:
    key = ("g", query.strip().lower())

    def fetch():
        data = _get(GEOCODE_URL, {"name": query.strip(), "count": 5, "language": "en", "format": "json"}, timeout)
        return [{
            "name": r.get("name"), "admin1": r.get("admin1"), "country": r.get("country"),
            "country_code": r.get("country_code"),
            "lat": float(r["latitude"]), "lon": float(r["longitude"]),
        } for r in (data.get("results") or []) if "latitude" in r and "longitude" in r]

    return _cached(key, fetch)
