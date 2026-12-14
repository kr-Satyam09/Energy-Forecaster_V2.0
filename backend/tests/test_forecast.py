import datetime as dt

import numpy as np
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app import weather as W
from app.models import Forecast
from conftest import fake_weather, forecast_body, register, today, with_csrf


def test_meta_lists_categories_and_attribution(client):
    m = client.get("/api/meta").json()
    names = [c["name"] for c in m["categories"]]
    assert "Office" in names and "Retail & food" in names
    assert {c["name"]: c["confidence"] for c in m["categories"]}["Retail & food"] == "low"
    assert "Open-Meteo" in m["weather_attribution"]


def test_anonymous_typical_forecast(client):
    with_csrf(client)
    r = client.post("/api/forecast", json=forecast_body())
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["mode"] == "typical" and len(out["days"]) == 7 and out["forecast_id"] is None
    assert all(d["low"] < d["kwh"] < d["high"] for d in out["days"])
    assert any("No bill" in w for w in out["warnings"])
    with client.app.state.SessionLocal() as s:
        row = s.scalar(select(Forecast))
    assert row.user_id is None and row.location_label is None
    assert row.lat == round(30.3165, 1)                       # anonymous location stored coarsely


def test_bill_mode_reproduces_the_bill(client):
    """Forecasting the bill's own period must add back up to the bill."""
    pred = client.app.state.predictor
    start, end = today() - dt.timedelta(days=40), today() - dt.timedelta(days=11)
    wx = fake_weather()(0, 0, start, end)
    out = pred.forecast("Office", 2500, None, wx, bill_kwh=30_000, bill_weather=wx)
    assert out["mode"] == "bill"
    assert abs(sum(d["kwh"] for d in out["days"]) - 30_000) < 5


def test_bill_mode_via_api(client):
    with_csrf(client)
    bill = {"kwh": 30000, "start_date": str(today() - dt.timedelta(days=40)),
            "end_date": str(today() - dt.timedelta(days=11))}
    r = client.post("/api/forecast", json=forecast_body(bill=bill))
    assert r.status_code == 200, r.text
    out = r.json()
    lo, hi = client.app.state.predictor.band["Office"]
    d = out["days"][0]
    assert out["mode"] == "bill"
    assert d["low"] == pytest.approx(d["kwh"] * lo, rel=0.01) and d["high"] == pytest.approx(d["kwh"] * hi, rel=0.01)
    # about 1,000 kWh/day from the bill, so the next days should be in that region
    assert 500 < np.mean([x["kwh"] for x in out["days"]]) < 2000


def test_unusual_bill_is_flagged(client):
    with_csrf(client)
    bill = {"kwh": 5, "start_date": str(today() - dt.timedelta(days=40)),
            "end_date": str(today() - dt.timedelta(days=11))}
    out = client.post("/api/forecast", json=forecast_body(bill=bill)).json()
    assert any("unusual" in w for w in out["warnings"])


@pytest.mark.parametrize("change", [
    {"category": "Shopping mall"},
    {"floor_area_m2": 1},
    {"days": 30},
    {"year_built": 3000},
    {"start_date": str(today() + dt.timedelta(days=20))},
    {"location": {"lat": 200, "lon": 0}},
    {"is_admin": True},                                  # unknown fields are refused
])
def test_invalid_inputs_rejected(client, change):
    with_csrf(client)
    assert client.post("/api/forecast", json=forecast_body(**change)).status_code == 422


@pytest.mark.parametrize("bill", [
    {"kwh": 100, "start_date": str(today() - dt.timedelta(days=10)), "end_date": str(today())},          # ends today
    {"kwh": 100, "start_date": str(today() - dt.timedelta(days=5)), "end_date": str(today() - dt.timedelta(days=2))},  # too short
    {"kwh": 100, "start_date": str(today() - dt.timedelta(days=120)), "end_date": str(today() - dt.timedelta(days=90))},  # too old
    {"kwh": -5, "start_date": str(today() - dt.timedelta(days=40)), "end_date": str(today() - dt.timedelta(days=11))},
])
def test_invalid_bill_rejected(client, bill):
    with_csrf(client)
    assert client.post("/api/forecast", json=forecast_body(bill=bill)).status_code == 422


def test_weather_outage_gives_clean_error(client, monkeypatch):
    def down(*a, **k):
        raise W.WeatherError("down")
    monkeypatch.setattr(W, "daily_weather", down)
    with_csrf(client)
    r = client.post("/api/forecast", json=forecast_body())
    assert r.status_code == 502 and "Weather" in r.json()["detail"]


def test_hot_weather_outside_training_range_warns(client, monkeypatch):
    monkeypatch.setattr(W, "daily_weather", fake_weather(temp=42))
    with_csrf(client)
    out = client.post("/api/forecast", json=forecast_body()).json()
    assert any("above the training data" in w for w in out["warnings"])


def test_low_confidence_category_warns(client):
    with_csrf(client)
    out = client.post("/api/forecast", json=forecast_body(category="Retail & food")).json()
    assert out["confidence"] == "low" and any("Low confidence" in w for w in out["warnings"])


def test_history_is_private_to_each_user(app_factory):
    with TestClient(app_factory()) as a, TestClient(app_factory()) as b:
        register(a, "a@example.com")
        fid = a.post("/api/forecast", json=forecast_body()).json()["forecast_id"]
        assert fid and a.get(f"/api/forecasts/{fid}").status_code == 200

        register(b, "b@example.com")
        assert b.get(f"/api/forecasts/{fid}").status_code == 404          # cannot read A's forecast
        assert b.get("/api/forecasts").json()["total"] == 0
        r = b.post("/api/feedback", json={"forecast_id": fid, "rating": 1})
        assert r.status_code == 404                                       # cannot attach feedback to it


def test_history_requires_sign_in(client):
    assert client.get("/api/forecasts").status_code == 401
