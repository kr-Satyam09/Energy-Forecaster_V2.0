import datetime as dt
import os
import secrets
import sys

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app import weather as W          # noqa: E402
from app.config import Settings       # noqa: E402
from app.limiter import limiter       # noqa: E402
from app.main import create_app       # noqa: E402

# Random per test run, so no key-like value is ever written in the code.
TEST_SECRET = secrets.token_urlsafe(48)


def make_settings(tmp_path, **kw):
    base = dict(env="test", secret_key=TEST_SECRET, database_url=f"sqlite:///{tmp_path}/test.db",
                app_origin="http://testserver", rate_limit=False)
    base.update(kw)
    return Settings(**base)


def fake_weather(temp=20.0):
    def _fw(lat, lon, start, end, timeout=8.0):
        dates = pd.date_range(start, end, freq="D").date
        n = len(dates)
        t = temp + np.sin(np.arange(n))          # small day-to-day variation
        return pd.DataFrame({"temp_mean": t, "temp_min": t - 5, "temp_max": t + 5, "dew_mean": t - 8},
                            index=dates)
    return _fw


@pytest.fixture
def app_factory(tmp_path, monkeypatch):
    monkeypatch.setattr(W, "daily_weather", fake_weather())
    limiter.reset()

    def _make(**kw):
        return create_app(make_settings(tmp_path, **kw))
    return _make


@pytest.fixture
def client(app_factory):
    with TestClient(app_factory()) as c:
        yield c


def with_csrf(c: TestClient) -> TestClient:
    """Fetch a CSRF token the way the website does and attach it to future requests."""
    token = c.get("/api/auth/csrf").json()["csrf"]
    c.headers["X-CSRF-Token"] = token
    return c


def register(c: TestClient, email="user@example.com", password="correct horse battery"):
    with_csrf(c)
    r = c.post("/api/auth/register", json={"email": email, "password": password})
    assert r.status_code == 201, r.text
    return r


def forecast_body(**kw):
    body = {"category": "Office", "floor_area_m2": 2500, "location": {"lat": 30.3165, "lon": 78.0322,
            "label": "Dehradun, India"}, "days": 7}
    body.update(kw)
    return body


def plan_body(**kw):
    body = {"category": "Retail & food", "floor_area_m2": 2500,
            "location": {"lat": 30.3165, "lon": 78.0322, "label": "Dehradun, India"}}
    body.update(kw)
    return body


def today():
    return dt.datetime.now(dt.timezone.utc).date()
