"""
Lumora API (repo: Energy Forecaster v2).

Same-origin by design: in development Vite proxies /api to this server, and in
production this server also serves the built website. So no CORS is enabled at all.
"""
import json
import logging
import os
import secrets
import time
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse
from sqlalchemy import text
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

from .config import Settings, get_settings
from . import migrate
from .db import make_engine, make_sessionmaker
from .limiter import limiter
from .predictor import Predictor
from .campus import CampusFactors
from .home import HomeModel
from .routes import account, admin, appliances, auth, billcheck, forecast, teaser
from .billcheck import Norms
from .security import csrf_ok

log = logging.getLogger("app")
access = logging.getLogger("access")


class JsonLogs(logging.Formatter):
    """One JSON object per line in production, so the host's log viewer can search fields."""
    def format(self, record):
        out = {"t": self.formatTime(record, "%Y-%m-%dT%H:%M:%S"), "level": record.levelname, "logger": record.name,
               "msg": record.getMessage()}
        out.update(getattr(record, "fields", {}))
        if record.exc_info:
            out["error"] = self.formatException(record.exc_info)
        return json.dumps(out)


def setup_logging(prod: bool) -> None:
    root = logging.getLogger()
    if any(getattr(h, "_ef", False) for h in root.handlers):
        return
    h = logging.StreamHandler()
    h._ef = True
    h.setFormatter(JsonLogs() if prod else logging.Formatter("%(levelname)s %(name)s: %(message)s"))
    root.addHandler(h)
    root.setLevel(logging.INFO)
    for noisy in ("httpx", "httpcore"):     # their INFO lines print full weather URLs, which include locations
        logging.getLogger(noisy).setLevel(logging.WARNING)
UNSAFE = {"POST", "PUT", "PATCH", "DELETE"}
MAX_BODY_BYTES = 64 * 1024
# The website: only our own files, plus Google profile photos. No inline scripts, no other hosts.
# 'wasm-unsafe-eval' lets the bill reader compile its WebAssembly OCR engine (served from this site);
# it does not allow JavaScript eval. Workers (the OCR and PDF readers) must come from this site too.
WEB_CSP = ("default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; style-src 'self'; font-src 'self'; "
           "connect-src 'self'; img-src 'self' data: https://lh3.googleusercontent.com; object-src 'none'; base-uri 'self'; "
           "form-action 'self'; frame-ancestors 'none'")
# Files whose names change when their content does (Vite's hashed assets, the versioned OCR folder)
# can be cached for a year; the browser then never downloads the 7 MB bill reader twice.
FOREVER = {"Cache-Control": "public, max-age=31536000, immutable"}
STATIC_DIR = Path(__file__).resolve().parent.parent / "static"   # built frontend, added in the frontend step


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    prod = settings.env == "production"
    setup_logging(prod)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        migrate.upgrade(app.state.engine)
        from .routes.auth import clean_old_demos
        with app.state.SessionLocal() as db:
            clean_old_demos(db, app.state.settings.demo_hours)      # demos left over from before a restart
        yield
        app.state.engine.dispose()

    app = FastAPI(title="Lumora API", version="2.0", lifespan=lifespan, redoc_url=None,
                  docs_url=None if prod else "/docs", openapi_url=None if prod else "/openapi.json")
    app.state.settings = settings
    app.state.engine = make_engine(settings.database_url)
    app.state.SessionLocal = make_sessionmaker(app.state.engine)
    app.state.predictor = Predictor(settings.model_path, settings.model_sha256)
    models_dir = os.path.dirname(settings.model_path)
    app.state.norms = Norms(os.path.join(models_dir, "household_norms.json"))
    home_path = os.path.join(models_dir, "home_model.joblib")       # homes: optional, the app runs without it
    app.state.home = (HomeModel(home_path, os.path.join(models_dir, "home_hourly.json"))
                      if os.path.exists(home_path) else None)
    campus_path = os.path.join(models_dir, "campus_factors.json")    # students present: optional too
    app.state.campus = CampusFactors(campus_path) if os.path.exists(campus_path) else None
    report_path = os.path.join(models_dir, "campus_report.json")
    app.state.campus_report = json.load(open(report_path)) if os.path.exists(report_path) else None
    app.state.limiter = limiter
    limiter.enabled = settings.rate_limit
    app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

    @app.exception_handler(RequestValidationError)
    async def _validation(request: Request, exc: RequestValidationError):
        # Plain messages only: never echo the submitted values back.
        msgs = [f"{'.'.join(str(p) for p in e['loc'][1:]) or 'request'}: {e['msg']}" for e in exc.errors()]
        return JSONResponse({"detail": msgs}, status_code=422)

    @app.exception_handler(Exception)
    async def _unexpected(request: Request, exc: Exception):
        log.exception("unhandled error on %s %s", request.method, request.url.path)
        return JSONResponse({"detail": "Something went wrong on our side."}, status_code=500)

    @app.middleware("http")
    async def guard(request: Request, call_next):
        # A short id per request, sent back as X-Request-ID, so an error a user reports can be found in
        # the logs. Logs hold method, path, status and time only: no query strings, bodies, IPs or emails.
        rid = secrets.token_hex(6)
        started = time.perf_counter()
        path = request.url.path
        if path.startswith("/api") and request.method in UNSAFE:
            size = request.headers.get("content-length")
            if size and size.isdigit() and int(size) > MAX_BODY_BYTES:
                return JSONResponse({"detail": "Request too large."}, status_code=413)
            origin = request.headers.get("origin")
            if origin and origin.rstrip("/") != settings.app_origin:
                return JSONResponse({"detail": "Cross-site request blocked."}, status_code=403)
            if not csrf_ok(request, settings):
                return JSONResponse({"detail": "Security token missing or expired. Refresh the page."},
                                    status_code=403)
        response = await call_next(request)
        if path.startswith("/api") and path != "/api/health":
            access.info("request", extra={"fields": {"id": rid, "method": request.method, "path": path,
                                                      "status": response.status_code,
                                                      "ms": round((time.perf_counter() - started) * 1000)}})
        h = response.headers
        h["X-Request-ID"] = rid
        h["X-Content-Type-Options"] = "nosniff"
        h["X-Frame-Options"] = "DENY"
        h["Referrer-Policy"] = "strict-origin-when-cross-origin"
        h["Permissions-Policy"] = "geolocation=(self), camera=(), microphone=(), payment=()"
        h["Cross-Origin-Opener-Policy"] = "same-origin"
        if settings.secure_cookies:
            h["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        if path.startswith("/api"):
            h["Cache-Control"] = "no-store"
            h["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'"
        else:
            h["Content-Security-Policy"] = WEB_CSP
        return response

    @app.get("/api/health")
    def health():
        """For the host's health check: the model is loaded and the database answers."""
        try:
            with app.state.engine.connect() as c:
                c.execute(text("SELECT 1"))
        except Exception:
            log.exception("health check: database not reachable")
            return JSONResponse({"ok": False, "db": "down"}, status_code=503)
        return {"ok": True, "db": "ok", "model_version": app.state.predictor.version}

    for r in (auth.router, forecast.router, appliances.router, billcheck.router, teaser.router, account.router, admin.router):
        app.include_router(r)

    # ---- one-service deploy: serve the built website (added in the frontend step) ----
    if (STATIC_DIR / "index.html").exists():
        @app.get("/{path:path}", include_in_schema=False)
        def spa(path: str):
            if path.startswith("api/"):
                raise HTTPException(404, "Not found.")
            f = (STATIC_DIR / path).resolve()
            if path and f.is_file() and STATIC_DIR in f.parents and f.name != "index.html":   # blocks ../ path traversal
                if path.startswith(("assets/", "ocr/")):
                    kind = "application/octet-stream" if f.suffix == ".gz" else None    # OCR data: raw bytes, not gzip-encoded
                    return FileResponse(f, headers=FOREVER, media_type=kind)
                return FileResponse(f)
            return HTMLResponse(index_html)

        # Link previews (WhatsApp, LinkedIn) need full addresses: fill in this site's own address.
        index_html = (STATIC_DIR / "index.html").read_text(encoding="utf-8").replace("__SITE_URL__", settings.app_origin)

    return app
