"""
All configuration comes from environment variables (or backend/.env in development).
Secrets never have defaults in code, and production refuses to start with unsafe settings.
"""
import os
from functools import lru_cache
from typing import Literal

from pydantic import SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    env: Literal["development", "test", "production"] = "development"
    secret_key: SecretStr                         # required, no default; signs CSRF and OAuth state
    database_url: str = "sqlite:///./dev.db"
    app_origin: str = "http://localhost:5173"     # the public address of the website
    session_days: int = 7

    # Google sign-in is optional: leave both empty to turn it off.
    google_client_id: str | None = None
    google_client_secret: SecretStr | None = None

    # Comma-separated. Admin is granted only to these emails AND only when the
    # email is verified by Google, so nobody can claim admin by registering locally.
    admin_emails: str = ""

    model_path: str = os.path.join(REPO, "models", "nonresidential_model.joblib")
    model_sha256: str | None = None               # if set, the model file must match this hash

    rate_limit: bool = True
    redis_url: str | None = None                  # shared rate-limit storage if >1 server instance
    weather_timeout_s: float = 8.0

    # "Try the demo": a temporary account with no email or password, deleted after demo_hours.
    demo_enabled: bool = True
    demo_hours: int = 24
    demo_max_active: int = 300                   # protects the free database from being filled up

    @model_validator(mode="after")
    def _check(self):
        if len(self.secret_key.get_secret_value()) < 32:
            raise ValueError("SECRET_KEY must be at least 32 characters.")
        if self.env == "production":
            if not self.app_origin.startswith("https://"):
                raise ValueError("APP_ORIGIN must use https in production.")
            if self.database_url.startswith("sqlite"):
                raise ValueError("Use PostgreSQL (Neon) in production, not SQLite.")
        if bool(self.google_client_id) != bool(self.google_client_secret):
            raise ValueError("Set both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, or neither.")
        for p in ("postgres://", "postgresql://"):   # Neon gives postgres://; SQLAlchemy needs the driver
            if self.database_url.startswith(p):
                self.database_url = "postgresql+psycopg://" + self.database_url[len(p):]
        self.app_origin = self.app_origin.rstrip("/")
        return self

    @property
    def secure_cookies(self) -> bool:
        return self.app_origin.startswith("https://")

    @property
    def google_enabled(self) -> bool:
        return bool(self.google_client_id and self.google_client_secret)

    @property
    def google_redirect_uri(self) -> str:
        return f"{self.app_origin}/api/auth/google/callback"

    @property
    def admin_email_set(self) -> set[str]:
        return {e.strip().lower() for e in self.admin_emails.split(",") if e.strip()}


@lru_cache
def get_settings() -> Settings:
    return Settings()
