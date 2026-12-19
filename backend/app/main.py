"""
Energy Forecaster v2 API.

Same-origin by design: in development Vite proxies /api to this server, and in
production this server also serves the built website. So no CORS is enabled at all.
"""
import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

from .config import Settings, get_settings
from . import migrate
from .db import make_engine, make_sessionmaker
from .limiter import limiter
from .predictor import Predictor
from .routes import account, admin, appliances, auth, billcheck, forecast
from .billcheck import Norms
from .security import csrf_ok

log = logging.getLogger("app")
UNSAFE = {"POST", "PUT", "PATCH", "DELETE"}
MAX_BODY_BYTES = 64 * 1024
# The website: only our own files, plus Google profile photos. No inline scripts, no other hosts.
WEB_CSP = ("default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; connect-src 'self'; "
           "img-src 'self' data: https://lh3.googleusercontent.com; object-src 'none'; base-uri 'self'; "
           "form-action 'self'; frame-ancestors 'none'")
STATIC_DIR = Path(__file__).resolve().parent.parent / "static"   # built frontend, added in the frontend step


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    prod = settings.env == "production"

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        migrate.upgrade(app.state.engine)
        from .routes.auth import clean_old_demos
        with app.state.SessionLocal() as db:
            clean_old_demos(db, app.state.settings.demo_hours)      # demos left over from before a restart
        yield
        app.state.engine.dispose()

    app = FastAPI(title="Energy Forecaster API", version="2.0", lifespan=lifespan, redoc_url=None,
                  docs_url=None if prod else "/docs", openapi_url=None if prod else "/openapi.json")
    app.state.settings = settings
    app.state.engine = make_engine(settings.database_url)
    app.state.SessionLocal = make_sessionmaker(app.state.engine)
    app.state.predictor = Predictor(settings.model_path, settings.model_sha256)
    app.state.norms = Norms(os.path.join(os.path.dirname(settings.model_path), "household_norms.json"))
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
        h = response.headers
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
        return {"ok": True, "model_version": app.state.predictor.version}

    for r in (auth.router, forecast.router, appliances.router, billcheck.router, account.router, admin.router):
        app.include_router(r)

    # ---- one-service deploy: serve the built website (added in the frontend step) ----
    if (STATIC_DIR / "index.html").exists():
        @app.get("/{path:path}", include_in_schema=False)
        def spa(path: str):
            if path.startswith("api/"):
                raise HTTPException(404, "Not found.")
            f = (STATIC_DIR / path).resolve()
            if path and f.is_file() and STATIC_DIR in f.parents:   # blocks ../ path traversal
                return FileResponse(f)
            return FileResponse(STATIC_DIR / "index.html")

    return app
