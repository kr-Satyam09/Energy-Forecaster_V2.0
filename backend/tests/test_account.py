from sqlalchemy import func, select

from app.models import Feedback, Forecast, Session, User
from conftest import forecast_body, register, with_csrf


def count(client, model):
    with client.app.state.SessionLocal() as s:
        return s.scalar(select(func.count()).select_from(model))


def test_feedback_needs_sign_in(client):
    with_csrf(client)
    assert client.post("/api/feedback", json={"rating": 5}).status_code == 401


def test_feedback_needs_some_content_and_defaults_to_no_training(client):
    register(client)
    assert client.post("/api/feedback", json={}).status_code == 422
    assert client.post("/api/feedback", json={"rating": 4}).status_code == 201
    with client.app.state.SessionLocal() as s:
        assert s.scalar(select(Feedback)).allow_training is False


def test_export_contains_my_data(client):
    register(client)
    fid = client.post("/api/forecast", json=forecast_body()).json()["forecast_id"]
    client.post("/api/feedback", json={"forecast_id": fid, "actual_kwh": 950, "allow_training": True})
    data = client.get("/api/account/export").json()
    assert data["account"]["email"] == "user@example.com"
    assert len(data["forecasts"]) == 1 and data["feedback"][0]["allow_training"] is True
    assert data["forecasts"][0]["location"] == "Dehradun, India"
    assert "password" not in str(data["account"]).replace("sign_in_methods", "").replace("'password'", "")


def test_delete_account_removes_everything(client):
    register(client)
    fid = client.post("/api/forecast", json=forecast_body()).json()["forecast_id"]
    client.post("/api/feedback", json={"forecast_id": fid, "rating": 5})

    assert client.request("DELETE", "/api/account", json={"confirm": "nope"}).status_code == 422
    r = client.request("DELETE", "/api/account", json={"confirm": "DELETE"})
    assert r.status_code == 200
    assert count(client, User) == count(client, Session) == count(client, Feedback) == count(client, Forecast) == 0
    assert client.get("/api/auth/me").json() is None


def test_delete_needs_csrf(client):
    register(client)
    del client.headers["X-CSRF-Token"]
    assert client.request("DELETE", "/api/account", json={"confirm": "DELETE"}).status_code == 403
    assert count(client, User) == 1


def test_anonymous_forecasts_survive_other_users_deletion(client):
    with_csrf(client)
    client.post("/api/forecast", json=forecast_body())          # anonymous
    register(client)
    client.request("DELETE", "/api/account", json={"confirm": "DELETE"})
    assert count(client, Forecast) == 1
