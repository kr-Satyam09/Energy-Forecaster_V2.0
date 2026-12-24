"""Homes: flats and houses use the home model (trained on Indian homes), through the same /api/forecast."""
import datetime as dt
import os

import pytest
from sqlalchemy import select

from app import weather as W
from app.home import HomeModel, home_type
from app.models import Forecast
from conftest import fake_weather, forecast_body, register, today

HOME = {"ac": 0, "geyser": 1, "cooler": 1, "people": 4}


def home_body(**kw):
    b = forecast_body(category="Home", floor_area_m2=56)
    b["home"] = dict(HOME)
    b.update(kw)
    return b


def test_home_type_from_what_it_has():
    assert home_type(0, 0) == "basic" and home_type(0, 1) == "water_heater"
    assert home_type(2, 0) == "ac" and home_type(1, 1) == "ac"


def test_meta_says_homes_work(client):
    assert client.get("/api/meta").json()["home_available"] is True


def test_typical_home_forecast(client):
    register(client)
    r = client.post("/api/forecast", json=home_body())
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["category"] == "Home" and out["home_type"] == "water_heater" and out["mode"] == "typical"
    assert len(out["days"]) == 7 and all(0 < d["low"] <= d["kwh"] <= d["high"] for d in out["days"])
    assert 0.5 < out["total_kwh"] / 7 < 30                    # an ordinary home: a few units a day
    assert any("No bill" in w for w in out["warnings"])
    assert out["hourly"] and len(out["hourly"]["weekday"]["share"]) == 24
    with client.app.state.SessionLocal() as s:                # saved like any forecast: history, actuals
        assert s.scalar(select(Forecast)).category == "Home"


def test_home_with_a_bill_follows_the_bill(client):
    register(client)
    end = today() - dt.timedelta(days=1)
    bill = {"kwh": 300, "start_date": (end - dt.timedelta(days=29)).isoformat(), "end_date": end.isoformat()}
    out = client.post("/api/forecast", json=home_body(bill=bill)).json()
    assert out["mode"] == "bill"
    per_day = out["total_kwh"] / len(out["days"])
    assert 6 < per_day < 15                                   # about 10 units a day, moved by weather and weekday


def test_a_hotter_week_means_more_units_in_an_ac_home(client, monkeypatch):
    if not client.app.state.home.weather:
        pytest.skip("home model trained without weather")
    register(client)
    end = today() - dt.timedelta(days=1)
    bill = {"kwh": 300, "start_date": (end - dt.timedelta(days=29)).isoformat(), "end_date": end.isoformat()}
    cool = client.post("/api/forecast", json=home_body(home={"ac": 2, "geyser": 0}, bill=bill)).json()["total_kwh"]

    def hot_future(lat, lon, start, end, timeout=8.0):          # the bill's month at 26 °C, next week at 36 °C
        return fake_weather(36.0 if start >= today() else 26.0)(lat, lon, start, end)
    monkeypatch.setattr(W, "daily_weather", hot_future)
    hot = client.post("/api/forecast", json=home_body(home={"ac": 2, "geyser": 0}, bill=bill)).json()["total_kwh"]
    assert hot > cool * 1.05


@pytest.mark.parametrize("change", [
    {"home": None},                                            # Home needs its details
    {"category": "Office"},                                    # details only go with Home
    {"home": {"ac": -1}}, {"home": {"ac": 50}}, {"home": {"ac": 1, "pool": 1}},
])
def test_home_input_checks(client, change):
    register(client)
    b = home_body(**change)
    if b.get("home") is None:
        b.pop("home")
    assert client.post("/api/forecast", json=b).status_code == 422


def test_without_the_home_model_homes_are_refused(app_factory, monkeypatch):
    from fastapi.testclient import TestClient
    with TestClient(app_factory()) as c:
        c.app.state.home = None
        register(c)
        r = c.post("/api/forecast", json=home_body())
        assert r.status_code == 422 and "Unknown building type" in r.text
        assert c.get("/api/meta").json()["home_available"] is False


def test_home_model_file_holds_no_household_data():
    path = os.path.join(os.path.dirname(__file__), "..", "..", "models", "home_model.joblib")
    m = HomeModel(path)
    for t, seasons in m.typical.items():
        for s, v in seasons.items():
            assert set(v) == {"p10", "p50", "p90", "n"} and v["n"] >= 3, (t, s)   # percentiles of several homes only
