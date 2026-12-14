"""
"Sign in with Google": OpenID Connect authorization-code flow with PKCE.

1. /api/auth/google/start  creates a random state, nonce and PKCE verifier, keeps
   them in a short-lived signed HttpOnly cookie, and redirects to Google.
2. Google sends the user back to /api/auth/google/callback with a one-time code.
3. The server checks the state, exchanges the code (with the client secret and the
   PKCE verifier) for an ID token, and verifies the token's signature, audience,
   issuer, expiry and nonce using Google's public keys.

Only fixed Google URLs are ever contacted; nothing user-supplied becomes a URL.
"""
import base64
import hashlib
import secrets
from urllib.parse import urlencode

import httpx
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token

AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
_transport = google_requests.Request()   # caches Google's signing keys


class GoogleAuthError(Exception):
    pass


def new_flow() -> dict:
    verifier = secrets.token_urlsafe(64)
    return {"state": secrets.token_urlsafe(24), "nonce": secrets.token_urlsafe(24), "verifier": verifier}


def authorization_url(settings, flow: dict) -> str:
    challenge = base64.urlsafe_b64encode(hashlib.sha256(flow["verifier"].encode()).digest()).rstrip(b"=").decode()
    return AUTH_URL + "?" + urlencode({
        "client_id": settings.google_client_id,
        "redirect_uri": settings.google_redirect_uri,
        "response_type": "code",
        "scope": "openid email profile",
        "state": flow["state"],
        "nonce": flow["nonce"],
        "code_challenge": challenge,
        "code_challenge_method": "S256",
        "prompt": "select_account",
    })


def exchange_code(settings, code: str, verifier: str) -> str:
    """Returns the raw ID token. Raises GoogleAuthError on any failure."""
    try:
        r = httpx.post(TOKEN_URL, timeout=10, follow_redirects=False, data={
            "code": code,
            "client_id": settings.google_client_id,
            "client_secret": settings.google_client_secret.get_secret_value(),
            "redirect_uri": settings.google_redirect_uri,
            "grant_type": "authorization_code",
            "code_verifier": verifier,
        })
    except httpx.HTTPError as e:
        raise GoogleAuthError("token request failed") from e
    if r.status_code != 200 or "id_token" not in r.json():
        raise GoogleAuthError(f"token endpoint returned {r.status_code}")
    return r.json()["id_token"]


def verify_id_token(settings, raw: str, expected_nonce: str) -> dict:
    """Checks signature, audience, issuer and expiry, then nonce and email verification."""
    try:
        claims = id_token.verify_oauth2_token(raw, _transport, settings.google_client_id)
    except ValueError as e:
        raise GoogleAuthError("invalid id token") from e
    if claims.get("iss") not in ("accounts.google.com", "https://accounts.google.com"):
        raise GoogleAuthError("wrong issuer")
    if not secrets.compare_digest(str(claims.get("nonce", "")), expected_nonce):
        raise GoogleAuthError("nonce mismatch")
    if not claims.get("email") or claims.get("email_verified") is not True:
        raise GoogleAuthError("email not verified by Google")
    return claims
