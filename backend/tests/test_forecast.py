import datetime as dt

import numpy as np
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app import weather as W
from app.models import Forecast
from conftest import fake_weather, forecast_body, plan_body, register, today, with_csrf


def test_meta_lists_categories_and_attribution(client):
    m = client.get("/api/meta").json()
    names = [c["name"] for c in m["categories"]]
    assert "Office" in names and "Retail & food" in names
    assert {c["name"]: c["confidence"] for c in m["categories"]}["Retail & food"] == "low"
    assert "Open-Meteo" in m["weather_attribution"]


def test_forecast_requires_sign_in(client):
    with_csrf(client)
    assert client.post("/api/forecast", json=forecast_body()).status_code == 401
    assert client.post("/api/plan", json=plan_body()).status_code == 401


def test_typical_forecast(client):
    register(client)
    r = client.post("/api/forecast", json=forecast_body())
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["mode"] == "typical" and len(out["days"]) == 7 and out["forecast_id"]
    assert all(d["low"] < d["kwh"] < d["high"] for d in out["days"])
    assert any("No bill" in w for w in out["warnings"])
    with client.app.state.SessionLocal() as s:
        row = s.scalar(select(Forecast))
    assert row.kind == "forecast" and row.location_label == "Dehradun, India"


def test_plan_gives_twelve_months_and_a_range(client, monkeypatch):
    calls = []
    def year(lat, lon, timeout=15.0):
        calls.append(1)
        end = today() - dt.timedelta(days=7)
        return fake_weather()(lat, lon, end - dt.timedelta(days=364), end)
    monkeypatch.setattr(W, "last_year_weather", year)
    register(client)
    r = client.post("/api/plan", json=plan_body())
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["mode"] == "plan" and len(out["months"]) == 12 and calls
    assert out["total_low"] < out["total_kwh"] < out["total_high"]
    assert abs(sum(m["kwh"] for m in out["months"]) - out["total_kwh"]) <= 12
    assert out["kwh_per_m2_year"] == pytest.approx(out["total_kwh"] / 2500, rel=0.01)
    hist = client.get("/api/forecasts").json()["items"]
    assert hist[0]["kind"] == "plan" and hist[0]["days"] == 365
    spark = hist[0]["spark"]                                    # the history list's mini chart: one bar a month
    assert spark["kind"] == "months" and len(spark["values"]) == 12
    assert spark["values"] == [round(m["kwh"], 1) for m in out["months"]]


def test_plan_rejects_a_bill(client):
    register(client)
    assert client.post("/api/plan", json=plan_body(bill={"kwh": 5})).status_code == 422


def test_bill_mode_reproduces_the_bill(client):
    """Forecasting the bill's own period must add back up to the bill."""
    pred = client.app.state.predictor
    start, end = today() - dt.timedelta(days=40), today() - dt.timedelta(days=11)
    wx = fake_weather()(0, 0, start, end)
    out = pred.forecast("Office", 2500, None, wx, bill_kwh=30_000, bill_weather=wx)
    assert out["mode"] == "bill"
    assert abs(sum(d["kwh"] for d in out["days"]) - 30_000) < 5


def test_bill_mode_via_api(client):
    register(client)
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
    register(client)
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
    register(client)
    assert client.post("/api/forecast", json=forecast_body(**change)).status_code == 422


@pytest.mark.parametrize("bill", [
    {"kwh": 100, "start_date": str(today() - dt.timedelta(days=10)), "end_date": str(today())},          # ends today
    {"kwh": 100, "start_date": str(today() - dt.timedelta(days=5)), "end_date": str(today() - dt.timedelta(days=2))},  # too short
    {"kwh": 100, "start_date": str(today() - dt.timedelta(days=120)), "end_date": str(today() - dt.timedelta(days=90))},  # too old
    {"kwh": -5, "start_date": str(today() - dt.timedelta(days=40)), "end_date": str(today() - dt.timedelta(days=11))},
])
def test_invalid_bill_rejected(client, bill):
    register(client)
    assert client.post("/api/forecast", json=forecast_body(bill=bill)).status_code == 422


def test_weather_outage_gives_clean_error(client, monkeypatch):
    def down(*a, **k):
        raise W.WeatherError("down")
    monkeypatch.setattr(W, "daily_weather", down)
    register(client)
    r = client.post("/api/forecast", json=forecast_body())
    assert r.status_code == 502 and "Weather" in r.json()["detail"]


def test_hot_weather_outside_training_range_warns(client, monkeypatch):
    monkeypatch.setattr(W, "daily_weather", fake_weather(temp=42))
    register(client)
    out = client.post("/api/forecast", json=forecast_body()).json()
    assert any("above the training data" in w for w in out["warnings"])


def test_low_confidence_category_warns(client):
    register(client)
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


def readings_body(n=28, end_offset=1, kwh=None):
    vals = kwh or [1000 if (i % 7) < 5 else 600 for i in range(n)]
    return {"end_date": str(today() - dt.timedelta(days=end_offset)), "kwh": vals}


def test_readings_mode_follows_the_buildings_weekly_pattern(client):
    register(client)
    r = client.post("/api/forecast", json=forecast_body(days=14, readings=readings_body()))
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["mode"] == "readings"
    lo, hi = client.app.state.predictor.read_band["Office"]
    d = out["days"][0]
    assert d["low"] == pytest.approx(d["kwh"] * lo, rel=0.01) and d["high"] == pytest.approx(d["kwh"] * hi, rel=0.01)
    # readings had a clear weekly rhythm (1000 on 5 days, 600 on 2): the forecast should keep it
    vals = sorted(x["kwh"] for x in out["days"][:7])
    assert vals[-1] / vals[0] > 1.3
    assert 550 < np.mean([x["kwh"] for x in out["days"]]) < 1100


@pytest.mark.parametrize("bad", [
    readings_body(n=10),                                  # too few days
    readings_body(n=40),                                  # too many
    readings_body(end_offset=0),                          # ends today
    readings_body(kwh=[0] * 20),                          # all zero
    readings_body(kwh=[-5] + [100] * 19),                 # negative
])
def test_invalid_readings_rejected(client, bad):
    register(client)
    assert client.post("/api/forecast", json=forecast_body(readings=bad)).status_code == 422


def test_bill_and_readings_together_rejected(client):
    register(client)
    bill = {"kwh": 30000, "start_date": str(today() - dt.timedelta(days=40)), "end_date": str(today() - dt.timedelta(days=11))}
    assert client.post("/api/forecast", json=forecast_body(bill=bill, readings=readings_body())).status_code == 422
