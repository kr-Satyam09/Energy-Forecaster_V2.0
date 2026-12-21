"""Things that matter once the site is live: health check, logs, link previews, the public teaser."""
import json
import logging

import pytest
from fastapi.testclient import TestClient

from app import weather as W
from app.main import JsonLogs


def test_health_checks_the_database(client):
    r = client.get("/api/health")
    assert r.status_code == 200 and r.json()["db"] == "ok" and r.json()["model_version"]


def test_health_reports_a_dead_database(app_factory):
    app = app_factory()
    with TestClient(app) as c:
        class Broken:                              # a database that doesn't answer
            def connect(self):
                raise RuntimeError("database down")
        real = app.state.engine
        app.state.engine = Broken()
        try:
            r = c.get("/api/health")
        finally:
            app.state.engine = real
        assert r.status_code == 503 and r.json() == {"ok": False, "db": "down"}


def test_every_response_has_a_request_id(client):
    a, b = client.get("/api/meta"), client.get("/api/meta")
    assert len(a.headers["X-Request-ID"]) == 12 and a.headers["X-Request-ID"] != b.headers["X-Request-ID"]


def test_access_log_has_no_personal_data(client, caplog, monkeypatch):
    monkeypatch.setattr(W, "geocode", lambda q, timeout=8.0: [])
    caplog.set_level(logging.INFO, logger="access")
    client.get("/api/geocode?q=Secret+Street+Dehradun")
    lines = [r for r in caplog.records if r.name == "access"]
    assert lines, "requests should be logged"
    f = lines[-1].fields
    assert f["path"] == "/api/geocode" and "Secret" not in json.dumps(f)     # no query string
    assert set(f) == {"id", "method", "path", "status", "ms"}                 # no IP, email or body


def test_json_log_format():
    rec = logging.LogRecord("access", logging.INFO, __file__, 1, "request", None, None)
    rec.fields = {"status": 200}
    out = json.loads(JsonLogs().format(rec))
    assert out["msg"] == "request" and out["status"] == 200 and out["level"] == "INFO"


def test_teaser_needs_no_account_and_saves_nothing(client):
    r = client.get("/api/teaser?lat=30.32&lon=78.03")
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["category"] == "Office" and out["floor_area_m2"] == 1000 and len(out["days"]) == 7
    assert out["total_low"] <= out["total_kwh"] <= out["total_high"]
    assert set(out["days"][0]) == {"date", "kwh", "low", "high", "temp_max"}


@pytest.mark.parametrize("kind,category,area", [("school", "Education", 2500), ("shop", "Retail & food", 300),
                                                 ("clinic", "Healthcare", 1500), ("hostel", "Lodging & dormitory", 2000)])
def test_teaser_building_types(client, kind, category, area):
    out = client.get(f"/api/teaser?lat=28.6&lon=77.2&type={kind}").json()
    assert out["type"] == kind and out["category"] == category and out["floor_area_m2"] == area


def test_bigger_typical_building_uses_more(client):
    shop = client.get("/api/teaser?lat=28.6&lon=77.2&type=shop").json()["total_kwh"]
    school = client.get("/api/teaser?lat=28.6&lon=77.2&type=school").json()["total_kwh"]
    assert school > shop


@pytest.mark.parametrize("q", ["lat=91&lon=0", "lat=0&lon=181", "lat=abc&lon=1", "lon=1",
                               "lat=1&lon=1&type=mall", "lat=1&lon=1&type=Office"])
def test_teaser_rejects_bad_places(client, q):
    assert client.get(f"/api/teaser?{q}").status_code == 422


def test_teaser_weather_down(client, monkeypatch):
    def down(*a, **k):
        raise W.WeatherError("down")
    monkeypatch.setattr(W, "daily_weather", down)
    r = client.get("/api/teaser?lat=30&lon=78")
    assert r.status_code == 503 and "weather" in r.json()["detail"].lower()


def test_teaser_is_rate_limited(app_factory):
    with TestClient(app_factory(rate_limit=True)) as c:
        codes = [c.get("/api/teaser?lat=30&lon=78").status_code for _ in range(12)]
        assert codes.count(429) >= 1


def test_link_previews_get_the_site_address(app_factory, tmp_path, monkeypatch):
    from app import main
    static = tmp_path / "static"
    static.mkdir()
    (static / "index.html").write_text('<meta property="og:image" content="__SITE_URL__/og.png" />')
    monkeypatch.setattr(main, "STATIC_DIR", static)
    with TestClient(app_factory(app_origin="https://example.org")) as c:
        html = c.get("/app/history").text
        assert 'content="https://example.org/og.png"' in html and "__SITE_URL__" not in html
        assert c.get("/index.html").text == html                 # served the same way, never raw
