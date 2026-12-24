import datetime as dt

import pytest
from fastapi.testclient import TestClient

from conftest import forecast_body, plan_body, register, with_csrf


def past_forecast(c, days=5, ago=6):
    start = (dt.date.today() - dt.timedelta(days=ago)).isoformat()
    r = c.post("/api/forecast", json=forecast_body(start_date=start, days=days))
    assert r.status_code == 200, r.text
    return r.json()


def put(c, fid, days, **kw):
    return c.put(f"/api/forecasts/{fid}/actuals", json={"days": days, **kw})


def test_enter_actuals_and_see_the_error(client):
    register(client)
    f = past_forecast(client)
    d0, d1 = f["days"][0], f["days"][1]
    r = put(client, f["forecast_id"], [{"date": d0["date"], "kwh": d0["kwh"] * 1.1}, {"date": d1["date"], "kwh": d1["kwh"] * 0.9}])
    assert r.status_code == 200, r.text
    c = r.json()["comparison"]
    assert c["n_days"] == 2
    expected = (abs(d0["kwh"] - d0["kwh"] * 1.1) + abs(d1["kwh"] - d1["kwh"] * 0.9)) / (d0["kwh"] * 1.1 + d1["kwh"] * 0.9) * 100
    assert c["wape_pct"] == pytest.approx(expected, abs=0.1)
    assert c["days"][0]["error_pct"] == pytest.approx((1 / 1.1 - 1) * 100, abs=0.1)   # forecast was 9% under
    # saved: the forecast page and the history list show it
    one = client.get(f"/api/forecasts/{f['forecast_id']}").json()
    assert one["comparison"]["n_days"] == 2 and len(one["actuals"]) == 2
    item = client.get("/api/forecasts").json()["items"][0]
    assert item["checked"]["n_days"] == 2 and item["ready_to_check"] is False
    assert item["spark"] == {"kind": "days", "values": [round(d["kwh"], 1) for d in f["days"]]}   # mini chart: one point a day


def test_ready_to_check_until_actuals_are_entered(client):
    register(client)
    f = past_forecast(client)
    lst = client.get("/api/forecasts").json()
    assert lst["ready_to_check"] == 1 and lst["items"][0]["ready_to_check"] is True
    put(client, f["forecast_id"], [{"date": f["days"][0]["date"], "kwh": 100}])
    assert client.get("/api/forecasts").json()["ready_to_check"] == 0
    # clearing them makes it ready again
    assert put(client, f["forecast_id"], []).json()["comparison"] is None
    assert client.get("/api/forecasts").json()["ready_to_check"] == 1


def test_future_and_unknown_days_rejected(client):
    register(client)
    f = past_forecast(client, days=10, ago=3)          # some days are still in the future
    future = [d["date"] for d in f["days"] if d["date"] > dt.date.today().isoformat()][0]
    assert put(client, f["forecast_id"], [{"date": future, "kwh": 5}]).status_code == 422
    assert put(client, f["forecast_id"], [{"date": "2020-01-01", "kwh": 5}]).status_code == 422
    day = f["days"][0]["date"]
    assert put(client, f["forecast_id"], [{"date": day, "kwh": 5}, {"date": day, "kwh": 6}]).status_code == 422
    assert put(client, f["forecast_id"], [{"date": day, "kwh": -1}]).status_code == 422
    assert put(client, f["forecast_id"], [{"date": day, "kwh": 5, "note": "x"}]).status_code == 422


def test_only_daily_forecasts_take_actuals(client, monkeypatch):
    from app import weather as W
    from conftest import fake_weather
    end = dt.date.today() - dt.timedelta(days=7)
    monkeypatch.setattr(W, "last_year_weather", lambda lat, lon, timeout=15.0: fake_weather()(lat, lon, end - dt.timedelta(days=364), end))
    register(client)
    p = client.post("/api/plan", json=plan_body()).json()
    assert put(client, p["forecast_id"], []).status_code == 422


def test_other_users_forecast_is_hidden(app_factory):
    app = app_factory()
    with TestClient(app) as a, TestClient(app) as b:
        register(a)
        f = past_forecast(a)
        register(b, email="other@example.com")
        assert put(b, f["forecast_id"], [{"date": f["days"][0]["date"], "kwh": 1}]).status_code == 404


def test_training_opt_in_is_explicit_and_admin_sees_numbers_only(app_factory):
    app = app_factory()
    with TestClient(app) as c:
        register(c)
        f = past_forecast(c)
        d = f["days"][0]
        assert put(c, f["forecast_id"], [{"date": d["date"], "kwh": d["kwh"]}]).json()["actuals_allow_training"] is False
        assert put(c, f["forecast_id"], [{"date": d["date"], "kwh": d["kwh"] * 2}], allow_training=True).json()["actuals_allow_training"] is True
        from app import models
        with app.state.SessionLocal() as s:
            s.get(models.User, 1).role = "admin"
            s.commit()
        rw = c.get("/api/admin/stats").json()["real_world"]
        assert rw["forecasts_checked"] == 1 and rw["days_checked"] == 1
        assert rw["wape_pct_by_input"]["typical"] == pytest.approx(50.0, abs=0.1)     # predicted half the actual


def test_actuals_need_sign_in_and_csrf(client):
    with_csrf(client)
    assert put(client, 1, []).status_code == 401
    register(client)
    f = past_forecast(client)
    del client.headers["X-CSRF-Token"]
    assert put(client, f["forecast_id"], []).status_code == 403
