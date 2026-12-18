"""
Passwords, sessions, CSRF and access-control dependencies.

Sessions: the browser gets a random 256-bit token in an HttpOnly cookie. The
database stores only its SHA-256 hash, so a database leak does not leak sessions.
Logout and account deletion remove the row, which ends the session immediately.

CSRF: signed double-submit token. The site reads the `csrf` cookie and sends it
back in an X-CSRF-Token header on every POST/PUT/PATCH/DELETE. Another website
cannot read our cookie, so it cannot produce the header.
"""
import base64
import datetime as dt
import hashlib
import hmac
import json
import secrets
import time

from argon2 import PasswordHasher
from argon2.exceptions import VerificationError, InvalidHashError
from fastapi import Depends, HTTPException, Request, Response
from sqlalchemy import delete, select
from sqlalchemy.orm import Session as DB

from .db import get_db
from .models import Session, User, utcnow

ph = PasswordHasher()
_DUMMY_HASH = ph.hash("timing-equaliser-not-a-real-password")

CSRF_COOKIE = "csrf"
CSRF_HEADER = "x-csrf-token"


def cookie_name(settings, base: str) -> str:
    # The __Host- prefix makes browsers refuse the cookie unless it is Secure,
    # has Path=/ and no Domain, which blocks cookie injection from other subdomains.
    return f"__Host-{base}" if settings.secure_cookies else base


# ---------------- passwords ----------------
def hash_password(pw: str) -> str:
    return ph.hash(pw)


def verify_password(user: User | None, pw: str) -> bool:
    """Constant-ish time whether or not the user exists, to avoid revealing which emails are registered."""
    target = user.password_hash if user and user.password_hash else _DUMMY_HASH
    try:
        ok = ph.verify(target, pw)
    except (VerificationError, InvalidHashError):
        ok = False
    return ok and bool(user and user.password_hash)


# ---------------- signing (CSRF tokens, OAuth state) ----------------
def _sign(secret: str, data: bytes) -> str:
    return hmac.new(secret.encode(), data, hashlib.sha256).hexdigest()


def sign_payload(secret: str, payload: dict) -> str:
    body = base64.urlsafe_b64encode(json.dumps({**payload, "t": int(time.time())}).encode()).decode()
    return f"{body}.{_sign(secret, body.encode())}"


def read_payload(secret: str, token: str | None, max_age_s: int) -> dict | None:
    if not token or "." not in token:
        return None
    body, sig = token.rsplit(".", 1)
    if not hmac.compare_digest(sig, _sign(secret, body.encode())):
        return None
    try:
        data = json.loads(base64.urlsafe_b64decode(body.encode()))
    except ValueError:
        return None
    if time.time() - data.get("t", 0) > max_age_s:
        return None
    return data


# ---------------- sessions ----------------
def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def start_session(db: DB, response: Response, user: User, settings, hours: float | None = None) -> None:
    now = utcnow()
    db.execute(delete(Session).where(Session.user_id == user.id, Session.expires_at < now))
    token = secrets.token_urlsafe(32)
    life = dt.timedelta(hours=hours) if hours else dt.timedelta(days=settings.session_days)
    db.add(Session(token_hash=_hash_token(token), user_id=user.id, expires_at=now + life))
    db.commit()
    response.set_cookie(cookie_name(settings, "session"), token, max_age=int(life.total_seconds()),
                        httponly=True, secure=settings.secure_cookies, samesite="lax", path="/")


def end_session(db: DB, request: Request, response: Response, settings) -> None:
    token = request.cookies.get(cookie_name(settings, "session"))
    if token:
        db.execute(delete(Session).where(Session.token_hash == _hash_token(token)))
        db.commit()
    response.delete_cookie(cookie_name(settings, "session"), path="/",
                           secure=settings.secure_cookies, httponly=True, samesite="lax")


def current_user(request: Request, db: DB = Depends(get_db)) -> User | None:
    settings = request.app.state.settings
    token = request.cookies.get(cookie_name(settings, "session"))
    if not token:
        return None
    s = db.scalar(select(Session).where(Session.token_hash == _hash_token(token)))
    if not s:
        return None
    expires = s.expires_at if s.expires_at.tzinfo else s.expires_at.replace(tzinfo=dt.timezone.utc)
    if expires < utcnow():
        db.delete(s)
        db.commit()
        return None
    return db.get(User, s.user_id)


def require_user(u: User | None = Depends(current_user)) -> User:
    if not u:
        raise HTTPException(401, "Please sign in first.")
    return u


def require_admin(u: User = Depends(require_user)) -> User:
    # Role is read from the database on every request, never from the client.
    if u.role != "admin":
        raise HTTPException(403, "Admin access only.")
    return u


# ---------------- CSRF ----------------
def new_csrf_token(settings) -> str:
    raw = secrets.token_urlsafe(24)
    return f"{raw}.{_sign(settings.secret_key.get_secret_value(), raw.encode())}"


def set_csrf_cookie(response: Response, token: str, settings) -> None:
    # Readable by our own JavaScript (not HttpOnly) by design; useless to other sites.
    response.set_cookie(cookie_name(settings, CSRF_COOKIE), token, max_age=86400 * 7,
                        httponly=False, secure=settings.secure_cookies, samesite="lax", path="/")


def csrf_ok(request: Request, settings) -> bool:
    cookie = request.cookies.get(cookie_name(settings, CSRF_COOKIE), "")
    header = request.headers.get(CSRF_HEADER, "")
    if not cookie or not header or not hmac.compare_digest(cookie, header):
        return False
    raw, _, sig = cookie.rpartition(".")
    return bool(raw) and hmac.compare_digest(sig, _sign(settings.secret_key.get_secret_value(), raw.encode()))
