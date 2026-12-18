import datetime as dt
import re
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import delete, select
from sqlalchemy.orm import Session as DB

from ..db import get_db
from ..limiter import limiter
from ..models import Feedback, Forecast, Session, User
from ..security import cookie_name, require_user

router = APIRouter(prefix="/api", tags=["account"])
_CTRL = re.compile(r"[\x00-\x1f\x7f]")


class FeedbackIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    forecast_id: int | None = None
    rating: int | None = Field(None, ge=1, le=5)
    actual_kwh: float | None = Field(None, ge=0, le=100_000_000)
    actual_date: dt.date | None = None
    comment: str | None = Field(None, max_length=1000)
    allow_training: bool = False          # must be ticked explicitly by the user

    @model_validator(mode="after")
    def _something(self):
        if self.rating is None and self.actual_kwh is None and not (self.comment or "").strip():
            raise ValueError("Add a rating, an actual kWh reading or a comment.")
        return self


@router.post("/feedback", status_code=201)
@limiter.limit("10/minute")
def feedback(request: Request, body: FeedbackIn, db: DB = Depends(get_db), user: User = Depends(require_user)):
    if body.forecast_id is not None:
        f = db.get(Forecast, body.forecast_id)
        if not f or f.user_id != user.id:
            raise HTTPException(404, "Forecast not found.")
    row = Feedback(user_id=user.id, forecast_id=body.forecast_id, rating=body.rating,
                   actual_kwh=body.actual_kwh, actual_date=body.actual_date,
                   comment=(body.comment or "").strip() or None, allow_training=body.allow_training)
    db.add(row)
    db.commit()
    return {"id": row.id}


@router.get("/account/export")
def export_my_data(db: DB = Depends(get_db), user: User = Depends(require_user)):
    """Everything we store about the signed-in user, as JSON."""
    forecasts = db.scalars(select(Forecast).where(Forecast.user_id == user.id)).all()
    fb = db.scalars(select(Feedback).where(Feedback.user_id == user.id)).all()
    return {
        "account": {"email": user.email, "display_name": user.display_name, "created_at": user.created_at.isoformat(),
                    "avatar_source": user.avatar_source, "avatar_seed": user.avatar_seed, "avatar_url": user.avatar_url,
                    "sign_in_methods": [m for m, on in (("password", user.password_hash), ("google", user.google_sub)) if on]},
        "forecasts": [{"id": f.id, "kind": f.kind, "created_at": f.created_at.isoformat(), "category": f.category,
                       "floor_area_m2": f.floor_area_m2, "location": f.location_label, "lat": f.lat, "lon": f.lon,
                       "start_date": f.start_date.isoformat(), "days": f.days, "result": f.result} for f in forecasts],
        "feedback": [{"id": x.id, "created_at": x.created_at.isoformat(), "forecast_id": x.forecast_id,
                      "rating": x.rating, "actual_kwh": x.actual_kwh,
                      "actual_date": x.actual_date.isoformat() if x.actual_date else None,
                      "comment": x.comment, "allow_training": x.allow_training} for x in fb],
    }


class ProfileIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    display_name: str | None = Field(None, max_length=80)
    avatar_source: Literal["generated", "google"] | None = None
    avatar_seed: int | None = Field(None, ge=0, le=11)


@router.patch("/account/profile")
@limiter.limit("20/minute")
def update_profile(request: Request, body: ProfileIn, db: DB = Depends(get_db), user: User = Depends(require_user)):
    from .auth import public_user
    if body.display_name is not None:
        user.display_name = _CTRL.sub("", body.display_name).strip() or None
    if body.avatar_source == "google" and not user.avatar_url:
        raise HTTPException(422, "No Google photo on this account. Sign in with Google to use it.")
    if body.avatar_source:
        user.avatar_source = body.avatar_source
    if body.avatar_seed is not None:
        user.avatar_seed = body.avatar_seed
    db.commit()
    return public_user(user)


def purge_user(db: DB, user: User) -> None:
    """Remove a user and everything stored about them."""
    for model in (Feedback, Forecast, Session):
        db.execute(delete(model).where(model.user_id == user.id))
    db.delete(user)
    db.commit()


class DeleteIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    confirm: Literal["DELETE"]


@router.delete("/account")
@limiter.limit("5/minute")
def delete_account(request: Request, body: DeleteIn, response: Response,
                   db: DB = Depends(get_db), user: User = Depends(require_user)):
    """Permanently deletes the user, their sessions, forecasts and feedback."""
    s = request.app.state.settings
    purge_user(db, user)
    response.delete_cookie(cookie_name(s, "session"), path="/", secure=s.secure_cookies, httponly=True)
    return {"deleted": True}
