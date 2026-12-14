import datetime as dt
import re

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from sqlalchemy import func, select
from sqlalchemy.orm import Session as DB

from .. import weather as W
from ..db import get_db
from ..limiter import limiter
from ..models import Forecast, User
from ..security import current_user, require_user

router = APIRouter(prefix="/api", tags=["forecast"])
_CTRL = re.compile(r"[\x00-\x1f\x7f]")


def _today() -> dt.date:
    return dt.datetime.now(dt.timezone.utc).date()


class LocationIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    label: str = Field("", max_length=120)

    @field_validator("label")
    @classmethod
    def _clean(cls, v):
        return _CTRL.sub("", v).strip()


class BillIn(BaseModel):
    """A recent electricity bill: total kWh over a period that ended in the past 92 days."""
    model_config = ConfigDict(extra="forbid")
    kwh: float = Field(gt=0, le=100_000_000)
    start_date: dt.date
    end_date: dt.date

    @model_validator(mode="after")
    def _period(self):
        n = (self.end_date - self.start_date).days + 1
        if not 7 <= n <= 62:
            raise ValueError("Bill period must be between 7 and 62 days.")
        if self.end_date >= _today():
            raise ValueError("Bill period must end before today.")
        if self.start_date < _today() - dt.timedelta(days=W.MAX_PAST_DAYS):
            raise ValueError(f"Bill period must be within the last {W.MAX_PAST_DAYS} days.")
        return self


class ForecastIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    category: str = Field(max_length=40)
    floor_area_m2: float = Field(ge=10, le=500_000)
    year_built: int | None = Field(None, ge=1800, le=2100)
    location: LocationIn
    start_date: dt.date | None = None
    days: int = Field(7, ge=1, le=14)
    bill: BillIn | None = None

    @model_validator(mode="after")
    def _dates(self):
        start = self.start_date or _today()
        end = start + dt.timedelta(days=self.days - 1)
        if start < _today() - dt.timedelta(days=W.MAX_PAST_DAYS):
            raise ValueError(f"Start date can be at most {W.MAX_PAST_DAYS} days in the past.")
        if end > _today() + dt.timedelta(days=W.MAX_AHEAD_DAYS):
            raise ValueError(f"Forecasts can reach at most {W.MAX_AHEAD_DAYS} days ahead.")
        if self.year_built and self.year_built > _today().year:
            raise ValueError("Year built cannot be in the future.")
        self.start_date = start
        return self


@router.get("/meta")
def meta(request: Request):
    m = request.app.state.predictor.meta()
    m["weather_attribution"] = W.ATTRIBUTION
    m["limits"] = {"max_days": 14, "max_ahead_days": W.MAX_AHEAD_DAYS, "bill_max_past_days": W.MAX_PAST_DAYS}
    return m


@router.get("/geocode")
@limiter.limit("30/minute")
def geocode(request: Request, q: str = Query(min_length=2, max_length=80)):
    try:
        return {"results": W.geocode(_CTRL.sub("", q), request.app.state.settings.weather_timeout_s)}
    except W.WeatherError:
        raise HTTPException(502, "Place search is unavailable right now. Please try again shortly.")


@router.post("/forecast")
@limiter.limit("20/minute")
def forecast(request: Request, body: ForecastIn, db: DB = Depends(get_db),
             user: User | None = Depends(current_user)):
    pred = request.app.state.predictor
    s = request.app.state.settings
    if body.category not in pred.categories:
        raise HTTPException(422, f"Unknown building type. Choose one of: {', '.join(pred.categories)}.")

    loc, end = body.location, body.start_date + dt.timedelta(days=body.days - 1)
    try:
        weather = W.daily_weather(loc.lat, loc.lon, body.start_date, end, s.weather_timeout_s)
        bill_weather = (W.daily_weather(loc.lat, loc.lon, body.bill.start_date, body.bill.end_date,
                                        s.weather_timeout_s) if body.bill else None)
    except W.WeatherError:
        raise HTTPException(502, "Weather data is unavailable right now. Please try again shortly.")

    result = pred.forecast(body.category, body.floor_area_m2, body.year_built, weather,
                           body.bill.kwh if body.bill else None, bill_weather)
    result["weather_attribution"] = W.ATTRIBUTION

    # Signed-in users keep exact location in their own history; anonymous ones are stored coarsely.
    digits = 3 if user else 1
    row = Forecast(user_id=user.id if user else None, model_version=result["model_version"],
                   category=body.category, floor_area_m2=body.floor_area_m2,
                   location_label=loc.label if user else None,
                   lat=round(loc.lat, digits), lon=round(loc.lon, digits),
                   start_date=body.start_date, days=body.days, used_bill=body.bill is not None,
                   total_kwh=result["total_kwh"], result=result)
    db.add(row)
    db.commit()
    result["forecast_id"] = row.id if user else None
    return result


@router.get("/forecasts")
def my_forecasts(limit: int = Query(20, ge=1, le=100), offset: int = Query(0, ge=0),
                 db: DB = Depends(get_db), user: User = Depends(require_user)):
    q = select(Forecast).where(Forecast.user_id == user.id)
    rows = db.scalars(q.order_by(Forecast.id.desc()).limit(limit).offset(offset)).all()
    total = db.scalar(select(func.count()).select_from(q.subquery()))
    return {"total": total, "items": [{
        "id": r.id, "created_at": r.created_at.isoformat(), "category": r.category,
        "floor_area_m2": r.floor_area_m2, "location": r.location_label, "start_date": r.start_date.isoformat(),
        "days": r.days, "used_bill": r.used_bill, "total_kwh": r.total_kwh,
    } for r in rows]}


@router.get("/forecasts/{forecast_id}")
def one_forecast(forecast_id: int, db: DB = Depends(get_db), user: User = Depends(require_user)):
    r = db.get(Forecast, forecast_id)
    if not r or r.user_id != user.id:      # 404 either way: don't reveal that someone else's exists
        raise HTTPException(404, "Forecast not found.")
    return {**r.result, "forecast_id": r.id, "created_at": r.created_at.isoformat(),
            "location": r.location_label, "floor_area_m2": r.floor_area_m2}
