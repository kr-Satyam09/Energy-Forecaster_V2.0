import datetime as dt
import json
import os

import pytest

from app import billcheck as B
from conftest import register

NORMS = json.load(open(os.path.join(os.path.dirname(__file__), "..", "..", "models", "household_norms.json")))


def period(days=30, ago=5):
    end = dt.date.today() - dt.timedelta(days=ago)
    return {"start_date": (end - dt.timedelta(days=days - 1)).isoformat(), "end_date": end.isoformat()}


def body(**kw):
    b = {"building": "home", "units": 150, "has_ac": False, "has_geyser": False, **period()}
    b.update(kw)
    return b


def test_norms_file_is_percentiles_only():
    assert NORMS["homes"] >= 100 and set(NORMS["types"]) == {"basic", "water_heater", "ac"}
    for t in NORMS["types"].values():
        for s in t["seasons"].values():
            assert set(s) == {"p10", "p25", "p50", "p75", "p90", "homes"}
            assert s["p10"] < s["p25"] < s["p50"] < s["p75"] < s["p90"]
            assert s["homes"] >= 15                                    # no tiny groups that could identify a home


def test_position_and_verdict():
    q = {"p10": 1, "p25": 2, "p50": 3, "p75": 4, "p90": 5}
    assert B.position(3, q) == 50 and B.position(4.5, q) == pytest.approx(82.5)
    assert B.position(0.5, q) == 5 and B.position(100, q) <= 99
    assert [B.verdict(p) for p in (10, 50, 80, 95)] == ["low", "normal", "a_bit_high", "high"]


def test_typical_home_bill_is_normal_and_saved(client):
    register(client)
    p = period(days=30, ago=5)
    n = B.Norms(os.path.join(os.path.dirname(__file__), "..", "..", "models", "household_norms.json"))
    units = round(n.per_day("basic", dt.date.fromisoformat(p["start_date"]), 30)["p50"] * 30, 1)   # a median home
    r = client.post("/api/bill-check", json=body(units=units, **p))
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["verdict"] == "normal" and 35 <= out["position"] <= 65
    assert out["home_type"] == "basic" and out["compared_with"]["homes"] >= 15
    assert out["per_day"] == pytest.approx(units / 30, abs=0.01)
    item = client.get("/api/forecasts").json()["items"][0]
    assert item["kind"] == "bill" and item["total_kwh"] == pytest.approx(units, abs=0.1)
    assert item["spark"] == {"kind": "position", "value": out["position"], "verdict": "normal"}
    assert client.get(f"/api/forecasts/{out['forecast_id']}").json()["verdict"] == "normal"


def test_units_that_cannot_be_right_are_flagged_not_cheered(client):
    """1 unit in a month (say, "Unit 1" read off a page of class notes) is not a "low bill": the
    result says to check the units. Normal bills carry no such warning."""
    register(client)
    tiny = client.post("/api/bill-check", json=body(units=1)).json()
    assert tiny["check_units"] is True and "fridge" in tiny["warnings"][0]
    huge = client.post("/api/bill-check", json=body(units=9000)).json()
    assert huge["check_units"] is True and "a lot for one home" in huge["warnings"][0]
    office = client.post("/api/bill-check", json=body(building="other", category="Office", floor_area_m2=2000, units=2)).json()
    assert office["check_units"] is True and "per m²" in office["warnings"][0]
    ok = client.post("/api/bill-check", json=body(units=150)).json()
    assert ok["check_units"] is False and ok["warnings"] == []
    assert B.plausibility(0.6, True) == [] and B.plausibility(0.4, True)


def test_high_bill_and_rate(client):
    register(client)
    out = client.post("/api/bill-check", json=body(units=900, amount=7200, has_ac=True)).json()
    assert out["verdict"] == "high" and out["home_type"] == "ac" and out["rate"] == 8.0
    assert out["reasons"]                                           # some plain-language next step


def test_ac_home_compares_with_ac_homes(client):
    register(client)
    a = client.post("/api/bill-check", json=body(units=200)).json()
    b = client.post("/api/bill-check", json=body(units=200, has_ac=True)).json()
    assert b["position"] < a["position"]                            # 200 units is more ordinary with an AC


def test_two_month_bill_is_compared_per_day(client):
    register(client)
    one = client.post("/api/bill-check", json=body(units=150, **period(days=30))).json()
    two = client.post("/api/bill-check", json=body(units=300, **period(days=60))).json()
    assert two["per_day"] == pytest.approx(one["per_day"], abs=0.01)


def test_other_building_uses_category_typical(client):
    register(client)
    r = client.post("/api/bill-check", json=body(building="other", category="Office", floor_area_m2=1000, units=12000))
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["compared_with"]["kind"] == "building"
    q = out["typical_per_month"]
    assert q["p10"] < q["p25"] < q["p50"] < q["p75"] < q["p90"]


def test_compare_with_my_appliance_plan(client):
    register(client)
    plan = client.post("/api/appliances", json={"title": "My flat", "building_type": "House",
                                                 "appliances": [{"kind": "fridge", "qty": 1, "use": 0,
                                                                 "choice": {"type": "frost_free", "litres": "250", "star": "3"}}]}).json()
    out = client.post("/api/bill-check", json=body(units=150, plan_id=plan["forecast_id"])).json()
    p = out["plan"]
    assert 10 < p["units"] < 25                                     # a fridge alone: about half a unit a day
    assert p["gap_pct"] > 80 and any("estimated" in r for r in out["reasons"])
    assert any("missing" in r for r in out["reasons"])


@pytest.mark.parametrize("bad", [
    {"units": 0}, {"units": -5},
    period(days=3), period(days=120),
    {"start_date": "2020-01-01", "end_date": "2020-01-31"},
    {"end_date": (dt.date.today() + dt.timedelta(days=5)).isoformat()},
    {"building": "factory"},
    {"building": "other"},                                          # needs a type and an area
    {"building": "other", "category": "Spaceship", "floor_area_m2": 100},
    {"note": "hi"},
])
def test_invalid_bills(client, bad):
    register(client)
    r = client.post("/api/bill-check", json=body(**bad))
    assert r.status_code == 422, r.text


def test_someone_elses_plan_is_hidden(app_factory):
    from fastapi.testclient import TestClient
    app = app_factory()
    with TestClient(app) as a, TestClient(app) as b:
        register(a)
        plan = a.post("/api/appliances", json={"building_type": "House", "appliances": [{"kind": "tv", "qty": 1, "use": 4}]}).json()
        register(b, email="b@example.com")
        assert b.post("/api/bill-check", json=body(plan_id=plan["forecast_id"])).status_code == 404


def test_bill_check_needs_sign_in(client):
    from conftest import with_csrf
    with_csrf(client)
    assert client.post("/api/bill-check", json=body()).status_code == 401
