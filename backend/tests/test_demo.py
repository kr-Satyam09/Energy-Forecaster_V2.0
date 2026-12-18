import datetime as dt

from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app import models
from conftest import forecast_body, register, with_csrf


def demo(c):
    with_csrf(c)
    r = c.post("/api/auth/demo")
    assert r.status_code == 201, r.text
    return r.json()


def users(app, **where):
    with app.state.SessionLocal() as s:
        q = select(func.count()).select_from(models.User)
        if "demo" in where:
            q = q.where(models.User.is_demo.is_(where["demo"]))
        return s.scalar(q)


def test_demo_works_without_an_account(app_factory):
    app = app_factory()
    with TestClient(app) as c:
        u = demo(c)
        assert u["is_demo"] is True and u["role"] == "user" and u["has_password"] is False
        assert u["email"].endswith("@demo.invalid")
        assert c.get("/api/auth/me").json()["is_demo"] is True
        assert c.post("/api/forecast", json=forecast_body()).status_code == 200      # the real features work
        assert c.get("/api/forecasts").json()["total"] == 1


def test_demo_session_lasts_one_day(app_factory):
    app = app_factory()
    with TestClient(app) as c:
        demo(c)
        with app.state.SessionLocal() as s:
            sess = s.scalars(select(models.Session)).one()
            created = sess.created_at.replace(tzinfo=dt.timezone.utc) if sess.created_at.tzinfo is None else sess.created_at
            expires = sess.expires_at.replace(tzinfo=dt.timezone.utc) if sess.expires_at.tzinfo is None else sess.expires_at
            assert abs((expires - created) - dt.timedelta(hours=24)) < dt.timedelta(minutes=1)


def test_sign_out_deletes_the_demo_and_its_data(app_factory):
    app = app_factory()
    with TestClient(app) as c:
        demo(c)
        c.post("/api/forecast", json=forecast_body())
        assert users(app, demo=True) == 1
        assert c.post("/api/auth/logout").status_code == 200
        assert users(app, demo=True) == 0
        with app.state.SessionLocal() as s:
            assert s.scalar(select(func.count()).select_from(models.Forecast)) == 0


def test_old_demos_are_cleaned_up(app_factory):
    app = app_factory()
    with TestClient(app) as a, TestClient(app) as b:
        demo(a)
        with app.state.SessionLocal() as s:
            u = s.scalars(select(models.User)).one()
            u.created_at = dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=25)
            s.commit()
        demo(b)                                        # starting a new demo removes expired ones
        assert users(app, demo=True) == 1
        assert a.get("/api/auth/me").json() is None


def test_demo_cap_protects_the_database(app_factory):
    app = app_factory(demo_max_active=1)
    with TestClient(app) as a, TestClient(app) as b:
        demo(a)
        with_csrf(b)
        assert b.post("/api/auth/demo").status_code == 503


def test_demo_can_be_switched_off(app_factory):
    with TestClient(app_factory(demo_enabled=False)) as c:
        with_csrf(c)
        assert c.post("/api/auth/demo").status_code == 404


def test_demo_has_no_password_and_no_admin(app_factory):
    app = app_factory(admin_emails="x@demo.invalid")
    with TestClient(app) as c:
        u = demo(c)
        r = c.post("/api/auth/password/change", json={"current_password": "x", "new_password": "a long new passphrase"})
        assert r.status_code == 400 and "demo" in r.json()["detail"].lower()
        assert c.get("/api/admin/stats").status_code == 403
        assert c.post("/api/auth/login", json={"email": u["email"], "password": "anything at all"}).status_code in (401, 422)


def test_demo_needs_csrf_and_real_users_are_untouched(app_factory):
    app = app_factory()
    with TestClient(app) as c, TestClient(app) as d:
        register(c)
        c.post("/api/auth/logout")
        assert d.post("/api/auth/demo").status_code == 403        # no CSRF token
        demo(d)
        d.post("/api/auth/logout")
        assert users(app, demo=False) == 1
