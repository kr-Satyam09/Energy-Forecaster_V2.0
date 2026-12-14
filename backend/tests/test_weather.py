"""Weather parsing, tested against a response shaped like Open-Meteo's (no network)."""
import datetime as dt

import pandas as pd
import pytest

from app import weather as W


@pytest.fixture(autouse=True)
def clear_cache():
    W._cache.clear()


def fake_response(start, days, drop_hours_on_last_day=0):
    times = pd.date_range(start, periods=24 * days, freq="h")
    if drop_hours_on_last_day:
        times = times[:-drop_hours_on_last_day]
    temps = [10 + (t.hour - 12) * 0.5 + t.day for t in times]
    return {"hourly": {"time": [t.strftime("%Y-%m-%dT%H:%M") for t in times],
                       "temperature_2m": temps, "dew_point_2m": [x - 6 for x in temps]}}


def test_hourly_values_become_daily_like_training(monkeypatch):
    start = dt.date(2026, 12, 1)
    calls = []

    def fake_get(url, params, timeout):
        calls.append((url, params))
        return fake_response(start, 3)
    monkeypatch.setattr(W, "_get", fake_get)

    out = W.daily_weather(30.3, 78.0, start, start + dt.timedelta(days=2))
    assert list(out.columns) == ["temp_mean", "temp_min", "temp_max", "dew_mean"]
    assert len(out) == 3
    day1 = out.iloc[0]
    assert day1["temp_min"] == pytest.approx(10 - 6 + 1) and day1["temp_max"] == pytest.approx(10 + 5.5 + 1)
    assert day1["dew_mean"] == pytest.approx(day1["temp_mean"] - 6)
    url, params = calls[0]
    assert url == W.FORECAST_URL and params["timezone"] == "auto"     # fixed host, local-time days

    W.daily_weather(30.3, 78.0, start, start + dt.timedelta(days=2))
    assert len(calls) == 1                                            # second call served from cache


def test_day_with_too_few_hours_is_an_error(monkeypatch):
    start = dt.date(2026, 12, 1)
    monkeypatch.setattr(W, "_get", lambda u, p, t: fake_response(start, 2, drop_hours_on_last_day=6))
    with pytest.raises(W.WeatherError):
        W.daily_weather(30.3, 78.0, start, start + dt.timedelta(days=1))


def test_empty_response_is_an_error(monkeypatch):
    monkeypatch.setattr(W, "_get", lambda u, p, t: {"hourly": {}})
    with pytest.raises(W.WeatherError):
        W.daily_weather(30.3, 78.0, dt.date(2026, 12, 1), dt.date(2026, 12, 2))


def test_geocode_keeps_only_needed_fields(monkeypatch):
    monkeypatch.setattr(W, "_get", lambda u, p, t: {"results": [
        {"name": "Dehradun", "latitude": 30.3, "longitude": 78.0, "country": "India", "admin1": "Uttarakhand",
         "country_code": "IN", "population": 578420, "elevation": 640},
        {"name": "Broken", "country": "Nowhere"},           # missing coordinates: dropped
    ]})
    res = W.geocode("Dehradun")
    assert res == [{"name": "Dehradun", "admin1": "Uttarakhand", "country": "India", "country_code": "IN",
                    "lat": 30.3, "lon": 78.0}]
