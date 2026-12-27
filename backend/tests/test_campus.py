"""Students present: colleges, schools and hostels scale their forecast by how full they will be,
using curves learned from the IIIT-Delhi campus (I-BLEND). The file holds curves only."""
import datetime as dt
import json
import os

import pytest

from app.campus import CampusFactors
from conftest import forecast_body, register, today

MODELS = os.path.join(os.path.dirname(__file__), "..", "..", "models")
F = CampusFactors(os.path.join(MODELS, "campus_factors.json"))


def bill(kwh=30000):
    end = today() - dt.timedelta(days=1)
    return {"kwh": kwh, "start_date": (end - dt.timedelta(days=29)).isoformat(), "end_date": end.isoformat()}


def test_curves_are_sensible():
    for c in ("Education", "Lodging & dormitory"):
        assert F.factor(c, 100) == pytest.approx(1.0)
        assert F.factor(c, 0) < F.factor(c, 50) < F.factor(c, 100) < F.factor(c, 120)   # more students, more use
        assert 0.3 < F.factor(c, 0) < 0.9                                                 # an empty campus still uses power
    assert F.factor("Education", 50, ref_pct=50) == pytest.approx(1.0)


def test_files_hold_aggregates_only():
    d = json.load(open(os.path.join(MODELS, "campus_factors.json")))
    assert set(d) <= {"version", "grid", "curves", "presets", "source", "source_url", "note"}
    r = json.load(open(os.path.join(MODELS, "campus_report.json")))
    assert r["data"]["hours"] > 10000 and "weekly" in r["eda"]
    assert not any(isinstance(v, list) and len(v) > 1000 for v in r["eda"]["weekly"].values())     # weekly means, not raw hours


def test_meta_and_public_report(client):
    m = client.get("/api/meta").json()["campus"]
    assert m["categories"]["Education"] == "academic" and m["presets"]["Lodging & dormitory"]["term"] == 100
    r = client.get("/api/campus-report")                       # public: the "How the model was built" page
    assert r.status_code == 200 and "pca" in r.json() and "selection" in r.json()


def test_holidays_forecast_less_than_term(client):
    register(client)
    term = client.post("/api/forecast", json=forecast_body(category="Education", floor_area_m2=5000, bill=bill())).json()
    half = client.post("/api/forecast", json=forecast_body(category="Education", floor_area_m2=5000, bill=bill(),
                                                           students={"pct": 30, "bill_pct": 100})).json()
    assert half["students"] == {"pct": 30, "ref_pct": 100, "factor": round(F.factor("Education", 30), 3)}
    assert half["total_kwh"] == pytest.approx(term["total_kwh"] * F.factor("Education", 30), rel=0.01)
    assert half["days"][0]["low"] < term["days"][0]["low"]
    # a bill taken during the holidays, forecasting a full term: more, not less
    back = client.post("/api/forecast", json=forecast_body(category="Education", floor_area_m2=5000, bill=bill(),
                                                           students={"pct": 100, "bill_pct": 35})).json()
    assert back["total_kwh"] > term["total_kwh"]


def test_students_only_for_campus_buildings(client):
    register(client)
    r = client.post("/api/forecast", json=forecast_body(category="Office", floor_area_m2=900, students={"pct": 50}))
    assert r.status_code == 422
    r = client.post("/api/forecast", json=forecast_body(category="Education", floor_area_m2=900, students={"pct": 200}))
    assert r.status_code == 422
