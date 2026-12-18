from fastapi.testclient import TestClient

from conftest import register, with_csrf

PW, NEW = "correct horse battery", "a brand new passphrase"


def login(c, pw):
    return c.post("/api/auth/login", json={"email": "user@example.com", "password": pw})


def test_change_password_signs_out_other_devices(app_factory):
    app = app_factory()
    with TestClient(app) as a, TestClient(app) as b:
        register(a)
        with_csrf(b); assert login(b, PW).status_code == 200
        assert a.get("/api/auth/sessions").json()["active"] == 2
        assert a.post("/api/auth/password/change", json={"current_password": "wrong one", "new_password": NEW}).status_code == 401
        assert a.post("/api/auth/password/change", json={"current_password": PW, "new_password": NEW}).status_code == 200
        assert a.get("/api/auth/me").json()["email"] == "user@example.com"     # this device stays in
        assert b.get("/api/auth/me").json() is None                             # the other is signed out
        assert login(b, PW).status_code == 401 and login(b, NEW).status_code == 200


def test_short_new_password_rejected(client):
    register(client)
    assert client.post("/api/auth/password/change", json={"current_password": PW, "new_password": "short"}).status_code == 422


def test_sign_out_everywhere(app_factory):
    app = app_factory()
    with TestClient(app) as a, TestClient(app) as b:
        register(a); with_csrf(b); login(b, PW)
        assert a.post("/api/auth/sessions/revoke-all").status_code == 200
        assert a.get("/api/auth/me").json() is None and b.get("/api/auth/me").json() is None


def test_no_email_reset_endpoints(client):
    """Email reset was dropped on purpose (it needs a paid, verified domain). Make sure it stays gone."""
    with_csrf(client)
    for path in ("/api/auth/password/forgot", "/api/auth/password/reset"):
        assert client.post(path, json={}).status_code in (404, 405)
    assert "password_reset" not in client.get("/api/meta").json()


def test_migrations_match_the_models(tmp_path):
    """If someone changes models.py without writing a migration, this fails."""
    from alembic.autogenerate import compare_metadata
    from alembic.migration import MigrationContext
    from app import migrate
    from app.db import Base, make_engine
    e = make_engine(f"sqlite:///{tmp_path}/m.db")
    migrate.upgrade(e)
    with e.connect() as c:
        diff = compare_metadata(MigrationContext.configure(c), Base.metadata)
    assert diff == []


def test_admin_reset_script_sets_password_and_signs_out(app_factory):
    import importlib.util, pathlib
    spec = importlib.util.spec_from_file_location("reset_password", pathlib.Path(__file__).parents[1] / "scripts" / "reset_password.py")
    mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
    app = app_factory()
    with TestClient(app) as c:
        register(c)
        url = app.state.settings.database_url
        assert "No account" in mod.set_password(url, "nobody@example.com", NEW)
        assert "Nothing was changed" in mod.set_password(url, "user@example.com", "short")
        assert login(c, PW).status_code == 200                                   # still the old password
        assert "New password set" in mod.set_password(url, "User@Example.com", NEW)
        assert c.get("/api/auth/me").json() is None                             # every session ended
        assert login(c, PW).status_code == 401 and login(c, NEW).status_code == 200
