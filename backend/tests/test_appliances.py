import calendar
import datetime as dt

import pytest

from conftest import register, with_csrf


def body(**kw):
    b = {"title": "My shop", "building_type": "Retail & food", "floor_area_m2": 100, "appliances": [
        {"name": "LED light", "watts": 10, "qty": 10, "hours_per_day": 12},
        {"name": "AC 1.5 ton", "watts": 1500, "qty": 1, "hours_per_day": 8, "months": [4, 5, 6, 7, 8, 9]},
    ]}
    b.update(kw)
    return b


def test_appliance_maths_and_breakdown(client):
    register(client)
    r = client.post("/api/appliances", json=body())
    assert r.status_code == 200, r.text
    out = r.json()
    year = dt.date.today().year
    days = [calendar.monthrange(year, m)[1] for m in range(1, 13)]
    led = [0.1 * 12 * d for d in days]                       # 10 x 10 W = 0.1 kW, 12 h a day
    ac = [1.5 * 8 * d if m in (4, 5, 6, 7, 8, 9) else 0 for m, d in zip(range(1, 13), days)]
    assert out["months"][0]["kwh"] == pytest.approx(led[0], abs=0.1)              # January: lights only
    assert out["months"][5]["kwh"] == pytest.approx(led[5] + ac[5], abs=0.1)      # June: lights + AC
    assert out["total_kwh"] == pytest.approx(sum(led) + sum(ac), abs=0.5)
    assert out["breakdown"][0]["name"] == "AC 1.5 ton"
    assert sum(b["share"] for b in out["breakdown"]) == pytest.approx(1)
    assert out["cross_check"]["position"] in ("below", "within", "above") and out["forecast_id"]
    assert client.get("/api/forecasts").json()["items"][0]["kind"] == "appliance"


def test_days_per_week_scales_use(client):
    register(client)
    a = client.post("/api/appliances", json=body(appliances=[{"name": "PC", "watts": 100, "qty": 1, "hours_per_day": 10}])).json()
    b = client.post("/api/appliances", json=body(appliances=[{"name": "PC", "watts": 100, "qty": 1, "hours_per_day": 10, "days_per_week": 5}])).json()
    assert b["total_kwh"] == pytest.approx(a["total_kwh"] * 5 / 7, rel=0.001)


def test_house_and_mall_allowed_without_comparison(client):
    register(client)
    out = client.post("/api/appliances", json=body(building_type="House", floor_area_m2=None)).json()
    assert out["cross_check"] is None and any("no real-building comparison" in w for w in out["warnings"])
    assert client.post("/api/appliances", json=body(building_type="Shopping mall")).status_code == 200


@pytest.mark.parametrize("bad", [
    {"building_type": "Spaceship"},
    {"appliances": []},
    {"appliances": [{"name": "x", "watts": -5, "qty": 1, "hours_per_day": 1}]},
    {"appliances": [{"name": "x", "watts": 5, "qty": 1, "hours_per_day": 25}]},
    {"appliances": [{"name": "x", "watts": 5, "qty": 1, "hours_per_day": 1, "months": [13]}]},
    {"appliances": [{"name": "  ", "watts": 5, "qty": 1, "hours_per_day": 1}]},
    {"appliances": [{"name": "x", "watts": 5, "qty": 1, "hours_per_day": 1, "price": 9}]},
    {"is_admin": True},
])
def test_invalid_appliance_input(client, bad):
    register(client)
    assert client.post("/api/appliances", json=body(**bad)).status_code == 422


def test_appliances_need_sign_in(client):
    with_csrf(client)
    assert client.post("/api/appliances", json=body()).status_code == 401


def test_forecast_includes_humidity_and_hourly_curve(client):
    from conftest import forecast_body
    register(client)
    out = client.post("/api/forecast", json=forecast_body()).json()
    assert 0 <= out["days"][0]["humidity"] <= 100
    hp = out["hourly"]
    assert hp and len(hp["weekday"]["share"]) == 24 and sum(hp["weekday"]["share"]) == pytest.approx(1, abs=0.01)
