import datetime as dt

from sqlalchemy import JSON, Boolean, Date, DateTime, Float, ForeignKey, Integer, String, Text, false
from sqlalchemy.orm import Mapped, mapped_column

from .db import Base


def utcnow():
    return dt.datetime.now(dt.timezone.utc)


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)   # stored lower-case
    display_name: Mapped[str | None] = mapped_column(String(80))
    password_hash: Mapped[str | None] = mapped_column(String(255))             # None for Google-only accounts
    google_sub: Mapped[str | None] = mapped_column(String(64), unique=True)    # Google's stable user id
    email_verified: Mapped[bool] = mapped_column(Boolean, default=False)       # True only via Google
    role: Mapped[str] = mapped_column(String(10), default="user")              # set by server only
    avatar_url: Mapped[str | None] = mapped_column(String(500))               # Google photo (googleusercontent only)
    avatar_source: Mapped[str] = mapped_column(String(10), default="generated")  # "generated" | "google"
    avatar_seed: Mapped[int] = mapped_column(Integer, default=0)               # which generated avatar (0-11)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())  # deleted after 24 h
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Session(Base):
    """Server-side sessions: the cookie holds a random token, the DB holds only its hash."""
    __tablename__ = "sessions"
    id: Mapped[int] = mapped_column(primary_key=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    expires_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True))


class Forecast(Base):
    __tablename__ = "forecasts"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(10), default="forecast")         # "forecast" | "plan"
    model_version: Mapped[str] = mapped_column(String(40))
    category: Mapped[str] = mapped_column(String(40), index=True)
    floor_area_m2: Mapped[float] = mapped_column(Float)
    location_label: Mapped[str | None] = mapped_column(String(120))
    lat: Mapped[float] = mapped_column(Float)     # rounded to ~11 km for anonymous users
    lon: Mapped[float] = mapped_column(Float)
    start_date: Mapped[dt.date] = mapped_column(Date)
    days: Mapped[int] = mapped_column(Integer)
    used_bill: Mapped[bool] = mapped_column(Boolean)
    total_kwh: Mapped[float] = mapped_column(Float)
    result: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    # What the meter really read, entered later by the user: {"2026-12-20": 812.5, ...}
    actuals: Mapped[dict | None] = mapped_column(JSON(none_as_null=True))
    actuals_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    actuals_allow_training: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())  # explicit opt-in


class Feedback(Base):
    __tablename__ = "feedback"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    forecast_id: Mapped[int | None] = mapped_column(ForeignKey("forecasts.id", ondelete="CASCADE"))
    rating: Mapped[int | None] = mapped_column(Integer)
    actual_kwh: Mapped[float | None] = mapped_column(Float)
    actual_date: Mapped[dt.date | None] = mapped_column(Date)
    comment: Mapped[str | None] = mapped_column(Text)
    allow_training: Mapped[bool] = mapped_column(Boolean, default=False)   # explicit opt-in
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

