from sqlalchemy import select

from app.models import Session, User
from conftest import register, with_csrf


def db(client):
    return client.app.state.SessionLocal()


def test_register_login_logout_flow(client):
    r = register(client, "Alice@Example.com")
    assert r.json()["email"] == "alice@example.com" and r.json()["role"] == "user"
    assert client.get("/api/auth/me").json()["email"] == "alice@example.com"

    assert client.post("/api/auth/logout").status_code == 200
    assert client.get("/api/auth/me").json() is None

    r = client.post("/api/auth/login", json={"email": "alice@example.com", "password": "correct horse battery"})
    assert r.status_code == 200
    assert client.get("/api/auth/me").json()["email"] == "alice@example.com"


def test_passwords_are_hashed_with_argon2(client):
    register(client)
    with db(client) as s:
        u = s.scalar(select(User))
    assert u.password_hash.startswith("$argon2") and "correct horse" not in u.password_hash


def test_session_token_is_stored_only_as_hash(client):
    register(client)
    token = client.cookies.get("session")
    with db(client) as s:
        stored = s.scalar(select(Session)).token_hash
    assert token and stored != token and len(stored) == 64


def test_role_cannot_be_set_by_client(client):
    with_csrf(client)
    r = client.post("/api/auth/register", json={"email": "m@example.com", "password": "x" * 12, "role": "admin"})
    assert r.status_code == 422


def test_duplicate_email_rejected(client):
    register(client)
    r = client.post("/api/auth/register", json={"email": "user@example.com", "password": "another password"})
    assert r.status_code == 409


def test_short_password_rejected(client):
    with_csrf(client)
    r = client.post("/api/auth/register", json={"email": "s@example.com", "password": "short"})
    assert r.status_code == 422


def test_wrong_password_and_unknown_email_give_same_answer(client):
    register(client)
    a = client.post("/api/auth/login", json={"email": "user@example.com", "password": "wrong password"})
    b = client.post("/api/auth/login", json={"email": "nobody@example.com", "password": "wrong password"})
    assert a.status_code == b.status_code == 401 and a.json() == b.json()


def test_logout_kills_the_session_on_the_server(client):
    register(client)
    stolen = client.cookies.get("session")
    client.post("/api/auth/logout")
    client.cookies.set("session", stolen)          # attacker replays the old cookie
    assert client.get("/api/auth/me").json() is None


def test_login_issues_a_new_session_token(client):
    register(client)
    first = client.cookies.get("session")
    client.post("/api/auth/login", json={"email": "user@example.com", "password": "correct horse battery"})
    assert client.cookies.get("session") != first


def test_admin_endpoint_access(client):
    assert client.get("/api/admin/stats").status_code == 401
    register(client)
    assert client.get("/api/admin/stats").status_code == 403


def test_registering_an_admin_email_locally_does_not_grant_admin(app_factory):
    from fastapi.testclient import TestClient
    with TestClient(app_factory(admin_emails="boss@example.com")) as c:
        r = register(c, "boss@example.com")
        assert r.json()["role"] == "user"
        assert c.get("/api/admin/stats").status_code == 403
