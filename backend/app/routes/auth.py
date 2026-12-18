import datetime as dt
import hmac
import logging
import secrets

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, ConfigDict, EmailStr, Field
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session as DB

from .. import google_oauth as g
from ..db import get_db
from ..limiter import limiter
from ..models import Session, User, utcnow
from .account import purge_user
from ..security import (cookie_name, current_user, end_session, hash_password, new_csrf_token,
                        read_payload, require_user, set_csrf_cookie, sign_payload, start_session,
                        verify_password)

router = APIRouter(prefix="/api/auth", tags=["auth"])
log = logging.getLogger("auth")


class RegisterIn(BaseModel):
    model_config = ConfigDict(extra="forbid")      # rejects extra fields such as "role"
    email: EmailStr
    password: str = Field(min_length=10, max_length=128)
    display_name: str | None = Field(None, max_length=80)


class LoginIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


def public_user(u: User | None):
    if not u:
        return None
    use_google = u.avatar_source == "google" and bool(u.avatar_url)
    return {"email": u.email, "display_name": u.display_name, "role": u.role, "is_demo": u.is_demo,
            "has_password": u.password_hash is not None, "has_google": u.google_sub is not None,
            "avatar": {"source": "google" if use_google else "generated", "seed": u.avatar_seed,
                       "url": u.avatar_url if use_google else None,
                       "google_available": bool(u.avatar_url)}}


GOOGLE_PHOTO_PREFIX = "https://lh3.googleusercontent.com/"


def _google_photo(claims) -> str | None:
    # Only Google's own image host is accepted, so the site never loads images from elsewhere.
    pic = str(claims.get("picture") or "")
    return pic[:500] if pic.startswith(GOOGLE_PHOTO_PREFIX) else None


def _apply_admin(u: User, settings):
    # Promote listed emails that Google has verified. Never from user input, and never a demotion here:
    # admins made with scripts/make_admin.py keep their role until removed with that script.
    if u.email_verified and u.email in settings.admin_email_set:
        u.role = "admin"


@router.get("/csrf")
def csrf(request: Request, response: Response):
    s = request.app.state.settings
    token = new_csrf_token(s)
    set_csrf_cookie(response, token, s)
    return {"csrf": token}


@router.get("/me")
def me(u: User | None = Depends(current_user)):
    return public_user(u)


@router.post("/register", status_code=201)
@limiter.limit("5/minute")
def register(request: Request, body: RegisterIn, response: Response, db: DB = Depends(get_db)):
    s = request.app.state.settings
    email = body.email.lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(409, "That email is already registered. Try signing in.")
    u = User(email=email, password_hash=hash_password(body.password),
             display_name=(body.display_name or "").strip() or None, avatar_seed=secrets.randbelow(12))
    db.add(u)
    db.commit()
    start_session(db, response, u, s)
    return public_user(u)


@router.post("/login")
@limiter.limit("10/minute")
def login(request: Request, body: LoginIn, response: Response, db: DB = Depends(get_db)):
    s = request.app.state.settings
    u = db.scalar(select(User).where(User.email == body.email.lower()))
    if not verify_password(u, body.password):
        raise HTTPException(401, "Email or password is incorrect.")
    start_session(db, response, u, s)      # always a new session token (no session fixation)
    return public_user(u)


@router.post("/logout")
def logout(request: Request, response: Response, db: DB = Depends(get_db), u: User | None = Depends(current_user)):
    end_session(db, request, response, request.app.state.settings)
    if u and u.is_demo:
        purge_user(db, u)                     # a demo keeps nothing once you leave
    return {"ok": True}


# ---------------- demo ----------------
DEMO_EMAIL_DOMAIN = "demo.invalid"           # a reserved domain: can never be a real inbox


def clean_old_demos(db: DB, hours: int) -> int:
    old = db.scalars(select(User).where(User.is_demo.is_(True),
                                        User.created_at < utcnow() - dt.timedelta(hours=hours))).all()
    for u in old:
        purge_user(db, u)
    return len(old)


@router.post("/demo", status_code=201)
@limiter.limit("5/hour")
def start_demo(request: Request, response: Response, db: DB = Depends(get_db)):
    """Try everything without an account. The demo account has no email or password, cannot
    become admin, and is deleted with all its data after demo_hours, or at sign-out."""
    s = request.app.state.settings
    if not s.demo_enabled:
        raise HTTPException(404, "The demo is switched off.")
    clean_old_demos(db, s.demo_hours)
    active = db.scalar(select(func.count()).select_from(User).where(User.is_demo.is_(True)))
    if active >= s.demo_max_active:
        raise HTTPException(503, "The demo is busy right now. Please try again later, or create a free account.")
    u = User(email=f"demo-{secrets.token_hex(8)}@{DEMO_EMAIL_DOMAIN}", display_name="Demo visitor",
             is_demo=True, avatar_seed=secrets.randbelow(12))
    db.add(u)
    db.commit()
    start_session(db, response, u, s, hours=s.demo_hours)
    return public_user(u)


# ---------------- Google ----------------
def _safe_next(path: str | None) -> str:
    # Only same-site relative paths: blocks open redirects like //evil.com or https://evil.com
    if not path or not path.startswith("/") or path.startswith("//") or "\\" in path:
        return "/"
    return path[:200]


@router.get("/google/start")
@limiter.limit("20/minute")
def google_start(request: Request, next: str | None = None):
    s = request.app.state.settings
    if not s.google_enabled:
        raise HTTPException(404, "Google sign-in is not enabled.")
    flow = g.new_flow()
    resp = RedirectResponse(g.authorization_url(s, flow), status_code=302)
    resp.set_cookie(cookie_name(s, "g_oauth"),
                    sign_payload(s.secret_key.get_secret_value(), {**flow, "next": _safe_next(next)}),
                    max_age=600, httponly=True, secure=s.secure_cookies, samesite="lax", path="/")
    return resp


@router.get("/google/callback")
@limiter.limit("20/minute")
def google_callback(request: Request, code: str | None = None, state: str | None = None,
                    error: str | None = None, db: DB = Depends(get_db)):
    s = request.app.state.settings
    if not s.google_enabled:
        raise HTTPException(404, "Google sign-in is not enabled.")
    fail = RedirectResponse("/login?error=google", status_code=302)
    fail.delete_cookie(cookie_name(s, "g_oauth"), path="/", secure=s.secure_cookies)

    flow = read_payload(s.secret_key.get_secret_value(), request.cookies.get(cookie_name(s, "g_oauth")), 600)
    if error or not code or not state or not flow or not hmac.compare_digest(state, flow["state"]):
        return fail
    try:
        claims = g.verify_id_token(s, g.exchange_code(s, code, flow["verifier"]), flow["nonce"])
    except g.GoogleAuthError as e:
        log.warning("google sign-in rejected: %s", e)
        return fail

    sub, email = str(claims["sub"]), claims["email"].lower()
    u = db.scalar(select(User).where(User.google_sub == sub))
    if not u:
        u = db.scalar(select(User).where(User.email == email))
        if u and u.google_sub and u.google_sub != sub:
            return fail                                    # email already linked to another Google account
        if u and not u.email_verified:
            # Someone registered this email with a password, but never proved they own it.
            # Google has now proved ownership, so the owner takes over: remove the unverified
            # password and end all existing sessions (prevents "pre-account-takeover").
            u.password_hash = None
            db.execute(delete(Session).where(Session.user_id == u.id))
        if not u:
            u = User(email=email, avatar_seed=secrets.randbelow(12), avatar_source="google")
            db.add(u)
        u.google_sub = sub
    u.email_verified = True
    if not u.display_name and claims.get("name"):
        u.display_name = str(claims["name"])[:80]
    u.avatar_url = _google_photo(claims)
    _apply_admin(u, s)
    db.commit()

    resp = RedirectResponse(flow.get("next", "/"), status_code=302)
    resp.delete_cookie(cookie_name(s, "g_oauth"), path="/", secure=s.secure_cookies)
    start_session(db, resp, u, s)
    return resp


# ---------------- password change and sessions ----------------
# There is no email "forgot password" link on purpose: sending email to any user needs a paid,
# verified domain. Google sign-in, change password and the admin script cover recovery.


class ChangePasswordIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=10, max_length=128)


@router.post("/password/change")
@limiter.limit("5/minute")
def change_password(request: Request, body: ChangePasswordIn, response: Response,
                    db: DB = Depends(get_db), user: User = Depends(require_user)):
    s = request.app.state.settings
    if user.is_demo:
        raise HTTPException(400, "The demo has no password. Create a free account to set one.")
    if not user.password_hash:
        raise HTTPException(400, "This account signs in with Google. It has no password to change.")
    if not verify_password(user, body.current_password):
        raise HTTPException(401, "Your current password is incorrect.")
    user.password_hash = hash_password(body.new_password)
    db.execute(delete(Session).where(Session.user_id == user.id))      # sign out everywhere else
    db.commit()
    start_session(db, response, user, s)                               # and keep this device signed in
    return {"ok": True}


@router.get("/sessions")
def my_sessions(db: DB = Depends(get_db), user: User = Depends(require_user)):
    from sqlalchemy import func
    n = db.scalar(select(func.count()).select_from(Session).where(Session.user_id == user.id, Session.expires_at > utcnow()))
    return {"active": n}


@router.post("/sessions/revoke-all")
def sign_out_everywhere(request: Request, response: Response, db: DB = Depends(get_db), user: User = Depends(require_user)):
    s = request.app.state.settings
    db.execute(delete(Session).where(Session.user_id == user.id))
    db.commit()
    response.delete_cookie(cookie_name(s, "session"), path="/", secure=s.secure_cookies, httponly=True)
    return {"ok": True}
