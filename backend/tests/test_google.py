"""Google sign-in. Google itself is replaced with fakes; no network calls are made."""
import secrets
from urllib.parse import parse_qs, urlparse

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app import google_oauth as g
from app.models import User
from conftest import register, with_csrf

GOOGLE = dict(google_client_id="test-client-id.apps.googleusercontent.com", google_client_secret=secrets.token_urlsafe(24))


@pytest.fixture
def gclient(app_factory, monkeypatch):
    claims = {"sub": "google-123", "email": "victim@example.com", "email_verified": True, "name": "Victim",
              "picture": "https://lh3.googleusercontent.com/a/photo123"}

    def fake_verify(settings, raw, nonce):
        assert raw == "fake-id-token"
        return dict(claims)

    monkeypatch.setattr(g, "exchange_code", lambda s, code, verifier: "fake-id-token")
    monkeypatch.setattr(g, "verify_id_token", fake_verify)
    with TestClient(app_factory(**GOOGLE, admin_emails="victim@example.com"), follow_redirects=False) as c:
        c.claims = claims
        yield c


def sign_in(c, next_path=None):
    r = c.get("/api/auth/google/start", params={"next": next_path} if next_path else None)
    state = parse_qs(urlparse(r.headers["location"]).query)["state"][0]
    return c.get("/api/auth/google/callback", params={"code": "one-time-code", "state": state})


def test_start_redirects_to_google_with_pkce_state_and_nonce(gclient):
    r = gclient.get("/api/auth/google/start")
    assert r.status_code == 302
    url = urlparse(r.headers["location"])
    q = parse_qs(url.query)
    assert url.netloc == "accounts.google.com"
    assert q["code_challenge_method"] == ["S256"] and q["code_challenge"][0]
    assert q["state"][0] and q["nonce"][0]
    assert q["redirect_uri"] == ["http://testserver/api/auth/google/callback"]
    assert "g_oauth" in r.headers["set-cookie"] and "HttpOnly" in r.headers["set-cookie"]


def test_successful_sign_in_creates_verified_user(gclient):
    r = sign_in(gclient, "/forecast")
    assert r.status_code == 302 and r.headers["location"] == "/forecast"
    me = gclient.get("/api/auth/me").json()
    assert me["email"] == "victim@example.com" and me["has_google"] and not me["has_password"]


def test_google_photo_is_used_and_other_hosts_are_ignored(gclient):
    sign_in(gclient)
    av = gclient.get("/api/auth/me").json()["avatar"]
    assert av["source"] == "google" and av["url"] == "https://lh3.googleusercontent.com/a/photo123"
    gclient.cookies.clear()
    gclient.claims["picture"] = "https://evil.example/tracker.png"
    sign_in(gclient)
    av = gclient.get("/api/auth/me").json()["avatar"]
    assert av["url"] is None and av["source"] == "generated"


def test_wrong_state_is_rejected(gclient):
    gclient.get("/api/auth/google/start")
    r = gclient.get("/api/auth/google/callback", params={"code": "c", "state": "attacker-state"})
    assert r.headers["location"].startswith("/login?error=google")
    assert gclient.get("/api/auth/me").json() is None


def test_callback_without_start_cookie_is_rejected(gclient):
    r = gclient.get("/api/auth/google/callback", params={"code": "c", "state": "s"})
    assert r.headers["location"].startswith("/login?error=google")


@pytest.mark.parametrize("bad", ["//evil.example", "https://evil.example", "/\\evil.example"])
def test_no_open_redirect(gclient, bad):
    r = sign_in(gclient, bad)
    assert r.headers["location"] == "/"


def test_pre_account_takeover_is_blocked(gclient):
    # An attacker registers the victim's email with their own password before the victim ever visits.
    register(gclient, "victim@example.com", "attacker password 1")
    attacker_cookie = gclient.cookies.get("session")
    gclient.cookies.clear()

    sign_in(gclient)                         # the real owner signs in with Google
    with gclient.app.state.SessionLocal() as s:
        u = s.scalar(select(User).where(User.email == "victim@example.com"))
    assert u.password_hash is None and u.email_verified and u.google_sub == "google-123"

    gclient.cookies.clear()
    gclient.cookies.set("session", attacker_cookie)
    assert gclient.get("/api/auth/me").json() is None          # attacker's session was ended
    with_csrf(gclient)
    r = gclient.post("/api/auth/login", json={"email": "victim@example.com", "password": "attacker password 1"})
    assert r.status_code == 401                                 # attacker's password no longer works


def test_email_linked_to_a_different_google_account_is_rejected(gclient):
    sign_in(gclient)
    gclient.cookies.clear()
    gclient.claims["sub"] = "google-999"     # different Google account, same email
    r = sign_in(gclient)
    assert r.headers["location"].startswith("/login?error=google")


def test_admin_only_for_listed_verified_google_email(gclient):
    sign_in(gclient)
    assert gclient.get("/api/auth/me").json()["role"] == "admin"
    assert gclient.get("/api/admin/stats").status_code == 200


def test_google_disabled_without_configuration(client):
    assert client.get("/api/auth/google/start", follow_redirects=False).status_code == 404


# ---- the real token checks, with Google's signature check replaced ----
def _settings():
    from conftest import make_settings
    import tempfile
    return make_settings(tempfile.mkdtemp(), **GOOGLE)


def _with_claims(monkeypatch, claims):
    monkeypatch.setattr(g.id_token, "verify_oauth2_token", lambda raw, req, aud: claims)


def test_verify_rejects_nonce_mismatch(monkeypatch):
    _with_claims(monkeypatch, {"iss": "https://accounts.google.com", "nonce": "other", "email": "a@b.c",
                               "email_verified": True, "sub": "1"})
    with pytest.raises(g.GoogleAuthError):
        g.verify_id_token(_settings(), "raw", "expected")


def test_verify_rejects_unverified_email(monkeypatch):
    _with_claims(monkeypatch, {"iss": "https://accounts.google.com", "nonce": "n", "email": "a@b.c",
                               "email_verified": False, "sub": "1"})
    with pytest.raises(g.GoogleAuthError):
        g.verify_id_token(_settings(), "raw", "n")


def test_verify_rejects_wrong_issuer(monkeypatch):
    _with_claims(monkeypatch, {"iss": "https://evil.example", "nonce": "n", "email": "a@b.c",
                               "email_verified": True, "sub": "1"})
    with pytest.raises(g.GoogleAuthError):
        g.verify_id_token(_settings(), "raw", "n")


def test_verify_rejects_bad_signature(monkeypatch):
    def boom(raw, req, aud):
        raise ValueError("bad signature")
    monkeypatch.setattr(g.id_token, "verify_oauth2_token", boom)
    with pytest.raises(g.GoogleAuthError):
        g.verify_id_token(_settings(), "raw", "n")
