"""Cross-cutting protections: CSRF, origin check, body size, headers, config guards."""
import pytest
from pydantic import ValidationError

from app.config import Settings
from conftest import TEST_SECRET, register, with_csrf


def test_post_without_csrf_token_is_blocked(client):
    r = client.post("/api/auth/register", json={"email": "a@example.com", "password": "x" * 12})
    assert r.status_code == 403


def test_forged_csrf_token_is_blocked(client):
    client.cookies.set("csrf", "made-up.value")
    client.headers["X-CSRF-Token"] = "made-up.value"
    r = client.post("/api/auth/register", json={"email": "a@example.com", "password": "x" * 12})
    assert r.status_code == 403


def test_csrf_header_must_match_cookie(client):
    with_csrf(client)
    client.headers["X-CSRF-Token"] = client.get("/api/auth/csrf").json()["csrf"] + "x"
    r = client.post("/api/auth/logout")
    assert r.status_code == 403


def test_cross_origin_post_is_blocked(client):
    with_csrf(client)
    r = client.post("/api/auth/logout", headers={"Origin": "https://evil.example"})
    assert r.status_code == 403


def test_oversized_body_is_rejected(client):
    with_csrf(client)
    r = client.post("/api/auth/login", content=b"{" + b" " * 70_000 + b"}",
                    headers={"Content-Type": "application/json"})
    assert r.status_code == 413


def test_security_headers(client):
    h = client.get("/api/health").headers
    assert h["x-content-type-options"] == "nosniff"
    assert h["x-frame-options"] == "DENY"
    assert h["cache-control"] == "no-store"
    assert "default-src 'none'" in h["content-security-policy"]


def test_website_csp_allows_only_own_files_and_google_photos(client):
    h = client.get("/some-page").headers
    assert "script-src 'self'" in h["content-security-policy"]
    assert "lh3.googleusercontent.com" in h["content-security-policy"]


def test_validation_errors_do_not_echo_input(client):
    with_csrf(client)
    secret_like = "SUPER-SECRET-VALUE-123"
    r = client.post("/api/auth/register", json={"email": secret_like, "password": "x" * 12})
    assert r.status_code == 422 and secret_like not in r.text


def test_rate_limit_on_login(app_factory):
    from fastapi.testclient import TestClient
    with TestClient(app_factory(rate_limit=True)) as c:
        with_csrf(c)
        codes = [c.post("/api/auth/login", json={"email": "x@example.com", "password": "nope"}).status_code
                 for _ in range(12)]
    assert codes[:10] == [401] * 10 and 429 in codes[10:]


def test_short_secret_refused():
    with pytest.raises(ValidationError):
        Settings(secret_key="short")


def test_production_requires_https_and_postgres():
    with pytest.raises(ValidationError):
        Settings(env="production", secret_key=TEST_SECRET, app_origin="http://x.com",
                 database_url="postgresql://u:p@h/db")
    with pytest.raises(ValidationError):
        Settings(env="production", secret_key=TEST_SECRET, app_origin="https://x.com",
                 database_url="sqlite:///./dev.db")


def test_google_needs_both_id_and_secret():
    with pytest.raises(ValidationError):
        Settings(secret_key=TEST_SECRET, google_client_id="abc")


def test_neon_url_gets_driver_name():
    s = Settings(secret_key=TEST_SECRET, database_url="postgres://u:p@host/db")
    assert s.database_url.startswith("postgresql+psycopg://")


def test_secure_cookies_use_host_prefix(app_factory):
    from fastapi.testclient import TestClient
    with TestClient(app_factory(app_origin="https://testserver"), base_url="https://testserver") as c:
        r = c.get("/api/auth/csrf")
        set_cookie = r.headers["set-cookie"]
    assert set_cookie.startswith("__Host-csrf=") and "Secure" in set_cookie


def test_docs_hidden_in_production(tmp_path, monkeypatch):
    from app.main import create_app
    from conftest import make_settings
    s = make_settings(tmp_path)
    object.__setattr__(s, "env", "production")
    app = create_app(s)
    assert app.docs_url is None and app.openapi_url is None


def test_register_then_session_cookie_is_httponly(client):
    r = register(client)
    sc = [v for k, v in r.headers.multi_items() if k == "set-cookie" and v.startswith("session=")][0]
    assert "HttpOnly" in sc and "SameSite=lax" in sc
