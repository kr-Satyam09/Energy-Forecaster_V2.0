import datetime as dt
import re

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from sqlalchemy import func, select
from sqlalchemy.orm import Session as DB

from .. import weather as W
from ..campus import GROUP as CAMPUS_GROUP, apply as apply_students
from ..accuracy import compare
from ..home import home_type
from .. import appliance_catalogue as cat
from ..models import utcnow
from ..db import get_db
from ..limiter import limiter
from ..models import Forecast, User
from ..security import require_user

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


class ReadingsIn(BaseModel):
    """Daily meter readings (kWh) for consecutive days ending on end_date."""
    model_config = ConfigDict(extra="forbid")
    end_date: dt.date
    kwh: list[float] = Field(min_length=14, max_length=31)

    @model_validator(mode="after")
    def _check(self):
        if any(not (0 <= v <= 10_000_000) for v in self.kwh):
            raise ValueError("Each reading must be between 0 and 10,000,000 kWh.")
        if sum(self.kwh) <= 0:
            raise ValueError("Readings cannot all be zero.")
        if self.end_date >= _today():
            raise ValueError("Readings must end before today.")
        if self.end_date - dt.timedelta(days=len(self.kwh) - 1) < _today() - dt.timedelta(days=W.MAX_PAST_DAYS):
            raise ValueError(f"Readings must be from the last {W.MAX_PAST_DAYS} days.")
        return self

    @property
    def start_date(self) -> dt.date:
        return self.end_date - dt.timedelta(days=len(self.kwh) - 1)


HOME = "Home"     # flats and houses: the home model, not the building model


class HomeIn(BaseModel):
    """What a home has. AC and water heating choose which group of Indian homes it is compared
    with; a room heater adds units on cold days; the whole list is added up as a second opinion.
    Rooms only set the floor area (sent as floor_area_m2)."""
    model_config = ConfigDict(extra="forbid")
    ac: int = Field(0, ge=0, le=20)
    geyser: int = Field(0, ge=0, le=10)
    cooler: int = Field(0, ge=0, le=20)
    people: int | None = Field(None, ge=1, le=50)
    fan: int = Field(0, ge=0, le=50)
    light: int = Field(0, ge=0, le=100)
    heater: int = Field(0, ge=0, le=10)
    immersion: int = Field(0, ge=0, le=10)
    fridge: int = Field(0, ge=0, le=5)
    tv: int = Field(0, ge=0, le=10)
    washer: int = Field(0, ge=0, le=5)
    iron: int = Field(0, ge=0, le=5)
    inverter: int = Field(0, ge=0, le=5)
    pump: int = Field(0, ge=0, le=5)
    laptop: int = Field(0, ge=0, le=20)


class StudentsIn(BaseModel):
    """How full the building will be, as a share of its usual students on a normal term day."""
    model_config = ConfigDict(extra="forbid")
    pct: int = Field(100, ge=0, le=130)          # on the forecast days
    bill_pct: int = Field(100, ge=0, le=130)     # when the bill or readings were taken


class ForecastIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    category: str = Field(max_length=40)
    floor_area_m2: float = Field(ge=10, le=500_000)
    year_built: int | None = Field(None, ge=1800, le=2100)
    location: LocationIn
    start_date: dt.date | None = None
    days: int = Field(7, ge=1, le=14)
    bill: BillIn | None = None
    readings: ReadingsIn | None = None
    home: HomeIn | None = None
    students: StudentsIn | None = None

    @model_validator(mode="after")
    def _dates(self):
        if (self.category == HOME) != (self.home is not None):
            raise ValueError("Home details go with the Home building type, and only with it.")
        if self.students and self.category not in CAMPUS_GROUP:
            raise ValueError("Students present applies only to education buildings and hostels.")
        if self.bill and self.readings:
            raise ValueError("Give either a bill or daily readings, not both.")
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
    m["google_sign_in"] = request.app.state.settings.google_enabled
    from .appliances import EXTRA_TYPES
    m["appliance_building_types"] = [c["name"] for c in m["categories"]] + EXTRA_TYPES
    m["home_available"] = request.app.state.home is not None
    m["campus"] = request.app.state.campus.meta() if request.app.state.campus else None
    m["limits"] = {"max_days": 14, "max_ahead_days": W.MAX_AHEAD_DAYS, "bill_max_past_days": W.MAX_PAST_DAYS}
    return m


@router.get("/campus-report")
@limiter.limit("30/minute")
def campus_report(request: Request):
    """The campus analysis behind "How the model was built" (aggregates only, no raw data)."""
    if request.app.state.campus_report is None:
        raise HTTPException(404, "The campus report has not been built.")
    return request.app.state.campus_report


@router.get("/geocode")
@limiter.limit("30/minute")
def geocode(request: Request, q: str = Query(min_length=2, max_length=80)):
    try:
        return {"results": W.geocode(_CTRL.sub("", q), request.app.state.settings.weather_timeout_s)}
    except W.WeatherError:
        raise HTTPException(502, "Place search is unavailable right now. Please try again shortly.")


def _check_category(pred, category, home_ok=False):
    if category == HOME and home_ok:
        return
    if category not in pred.categories:
        raise HTTPException(422, f"Unknown building type. Choose one of: {', '.join(pred.categories)}.")


def _save(db, user, kind, body, start, days, result) -> int:
    loc = body.location
    row = Forecast(user_id=user.id, kind=kind, model_version=result["model_version"], category=body.category,
                   floor_area_m2=body.floor_area_m2, location_label=loc.label or None,
                   lat=round(loc.lat, 3), lon=round(loc.lon, 3), start_date=start, days=days,
                   used_bill=getattr(body, "bill", None) is not None or getattr(body, "readings", None) is not None, total_kwh=result["total_kwh"], result=result)
    db.add(row)
    db.commit()
    return row.id


@router.post("/forecast")
@limiter.limit("20/minute")
def forecast(request: Request, body: ForecastIn, db: DB = Depends(get_db), user: User = Depends(require_user)):
    pred, s = request.app.state.predictor, request.app.state.settings
    _check_category(pred, body.category, home_ok=request.app.state.home is not None)
    loc, end = body.location, body.start_date + dt.timedelta(days=body.days - 1)
    if body.category == HOME:
        result = _home(request.app.state.home, body, end, s)
        result["weather_attribution"] = W.ATTRIBUTION
        result["location"] = body.location.label
        result["forecast_id"] = _save(db, user, "forecast", body, body.start_date, body.days, result)
        return result
    try:
        weather = W.daily_weather(loc.lat, loc.lon, body.start_date, end, s.weather_timeout_s)
        bill_weather = (W.daily_weather(loc.lat, loc.lon, body.bill.start_date, body.bill.end_date,
                                        s.weather_timeout_s) if body.bill else None)
        read_weather = (W.daily_weather(loc.lat, loc.lon, body.readings.start_date, body.readings.end_date,
                                        s.weather_timeout_s) if body.readings else None)
    except W.WeatherError:
        raise HTTPException(502, "Weather data is unavailable right now. Please try again shortly.")
    result = pred.forecast(body.category, body.floor_area_m2, body.year_built, weather,
                           body.bill.kwh if body.bill else None, bill_weather,
                           body.readings.kwh if body.readings else None, read_weather)
    campus = request.app.state.campus
    if body.students and campus:
        ref = body.students.bill_pct if (body.bill or body.readings) else 100     # "typical" means a normal term
        apply_students(result, campus.factor(body.category, body.students.pct, ref), body.students.pct, ref)
    result["weather_attribution"] = W.ATTRIBUTION
    result["location"] = body.location.label
    result["forecast_id"] = _save(db, user, "forecast", body, body.start_date, body.days, result)
    return result


def _home(hm, body, end, s) -> dict:
    """A home: weather for the days, and for the reference period the level comes from."""
    loc = body.location
    try:
        weather = W.daily_weather(loc.lat, loc.lon, body.start_date, end, s.weather_timeout_s)
        if body.bill:
            ref = W.daily_weather(loc.lat, loc.lon, body.bill.start_date, body.bill.end_date, s.weather_timeout_s)
        elif body.readings:
            ref = W.daily_weather(loc.lat, loc.lon, body.readings.start_date, body.readings.end_date, s.weather_timeout_s)
        else:       # the 30 days before the forecast (as far back as the weather service keeps)
            first = max(body.start_date - dt.timedelta(days=30), _today() - dt.timedelta(days=W.MAX_PAST_DAYS))
            last = max(first, body.start_date - dt.timedelta(days=1))
            ref = W.daily_weather(loc.lat, loc.lon, first, last, s.weather_timeout_s)
    except W.WeatherError:
        raise HTTPException(502, "Weather data is unavailable right now. Please try again shortly.")
    h = body.home
    out = hm.forecast(home_type(h.ac, h.geyser + h.immersion), weather, ref,
                      body.bill.kwh if body.bill else None,
                      (body.bill.end_date - body.bill.start_date).days + 1 if body.bill else None,
                      body.readings.kwh if body.readings else None,
                      heaters=h.heater)
    out["appliance_check"] = appliance_check(h, body.start_date)
    return out


HOME_KINDS = ["ac", "cooler", "fan", "light", "heater", "geyser", "immersion", "fridge", "tv", "washer", "iron", "inverter", "pump", "laptop"]


def appliance_check(h: HomeIn, day: dt.date) -> dict:
    """The person's appliance list added up with the appliance planner's maths (ordinary sizes and
    hours), for the forecast's month. A second opinion beside the model, not part of it."""
    from .appliances import ApplianceIn, _month_kwh
    import calendar
    rows = []
    for k in HOME_KINDS:
        n = getattr(h, k)
        if not n:
            continue
        spec = cat.KINDS[k]
        a = ApplianceIn(kind=k, qty=n, choice=cat.defaults(k), watts=spec.get("watts"),
                        use=spec.get("hours", spec.get("uses", 1)), months=spec["months"])
        kwh = _month_kwh(a, cat.rate(k, a.choice, a.watts), day.year, day.month)
        if kwh > 0:
            rows.append({"kind": k, "name": spec["name"], "qty": n, "kwh_month": round(kwh, 1)})
    rows.sort(key=lambda r: -r["kwh_month"])
    month = sum(r["kwh_month"] for r in rows)
    days = calendar.monthrange(day.year, day.month)[1]
    return {"month": day.month, "kwh_month": round(month, 1), "kwh_day": round(month / days, 1), "items": rows}


class PlanIn(BaseModel):
    """A building that does not exist yet: no bill, no dates, a yearly estimate."""
    model_config = ConfigDict(extra="forbid")
    category: str = Field(max_length=40)
    floor_area_m2: float = Field(ge=10, le=500_000)
    year_built: int | None = Field(None, ge=1800, le=2100)
    location: LocationIn


@router.post("/plan")
@limiter.limit("10/minute")
def plan(request: Request, body: PlanIn, db: DB = Depends(get_db), user: User = Depends(require_user)):
    pred, s = request.app.state.predictor, request.app.state.settings
    _check_category(pred, body.category)
    try:
        year = W.last_year_weather(body.location.lat, body.location.lon, max(s.weather_timeout_s, 15.0))
    except W.WeatherError:
        raise HTTPException(502, "Weather data is unavailable right now. Please try again shortly.")
    result = pred.plan(body.category, body.floor_area_m2, body.year_built, year)
    result["weather_attribution"] = W.ATTRIBUTION
    result["location"] = body.location.label
    result["forecast_id"] = _save(db, user, "plan", body, year.index[0], 365, result)
    return result


def _spark(r: Forecast) -> dict | None:
    """A tiny picture of a saved result for the history list: the daily or monthly units
    (rounded, at most 31 points), or where a bill sat among similar homes (0 to 100)."""
    res = r.result or {}
    if r.kind == "forecast" and res.get("days"):
        return {"kind": "days", "values": [round(d["kwh"], 1) for d in res["days"][:31]]}
    if r.kind in ("plan", "appliance") and res.get("months"):
        return {"kind": "months", "values": [round(m["kwh"], 1) for m in res["months"][:12]]}
    if r.kind == "bill" and res.get("position") is not None:
        return {"kind": "position", "value": res["position"], "verdict": res.get("verdict")}
    return None


def _ready_to_check(r: Forecast) -> bool:
    """A daily forecast whose first day is over, with nothing entered yet."""
    return r.kind == "forecast" and not r.actuals and r.start_date < _today()


@router.get("/forecasts")
def my_forecasts(limit: int = Query(20, ge=1, le=100), offset: int = Query(0, ge=0),
                 db: DB = Depends(get_db), user: User = Depends(require_user)):
    q = select(Forecast).where(Forecast.user_id == user.id)
    rows = db.scalars(q.order_by(Forecast.id.desc()).limit(limit).offset(offset)).all()
    total = db.scalar(select(func.count()).select_from(q.subquery()))
    ready = db.scalar(select(func.count()).select_from(Forecast).where(
        Forecast.user_id == user.id, Forecast.kind == "forecast", Forecast.actuals.is_(None), Forecast.start_date < _today()))
    items = []
    for r in rows:
        c = compare(r.result.get("days", []), r.actuals) if r.kind == "forecast" else None
        items.append({
            "id": r.id, "kind": r.kind, "created_at": r.created_at.isoformat(), "category": r.category,
            "floor_area_m2": r.floor_area_m2, "location": r.location_label, "start_date": r.start_date.isoformat(),
            "days": r.days, "used_bill": r.used_bill, "total_kwh": r.total_kwh,
            "checked": {"n_days": c["n_days"], "wape_pct": c["wape_pct"]} if c else None,
            "ready_to_check": _ready_to_check(r),
            "spark": _spark(r),
        })
    return {"total": total, "ready_to_check": ready, "items": items}


def _own(db, user, forecast_id) -> Forecast:
    r = db.get(Forecast, forecast_id)
    if not r or r.user_id != user.id:      # 404 either way: don't reveal that someone else's exists
        raise HTTPException(404, "Forecast not found.")
    return r


@router.get("/forecasts/{forecast_id}")
def one_forecast(forecast_id: int, db: DB = Depends(get_db), user: User = Depends(require_user)):
    r = _own(db, user, forecast_id)
    out = {**r.result, "forecast_id": r.id, "kind": r.kind, "created_at": r.created_at.isoformat(),
           "location": r.location_label, "floor_area_m2": r.floor_area_m2}
    if r.kind == "forecast":
        out["actuals"] = r.actuals or {}
        out["actuals_allow_training"] = r.actuals_allow_training
        out["comparison"] = compare(r.result.get("days", []), r.actuals)
    return out


class ActualDayIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    date: dt.date
    kwh: float = Field(ge=0, le=10_000_000)


class ActualsIn(BaseModel):
    """What the meter really read on some or all of the forecast's days. An empty list clears them."""
    model_config = ConfigDict(extra="forbid")
    days: list[ActualDayIn] = Field(max_length=14)
    allow_training: bool = False          # must be ticked explicitly by the user


@router.put("/forecasts/{forecast_id}/actuals")
@limiter.limit("30/minute")
def save_actuals(request: Request, forecast_id: int, body: ActualsIn,
                 db: DB = Depends(get_db), user: User = Depends(require_user)):
    r = _own(db, user, forecast_id)
    if r.kind != "forecast":
        raise HTTPException(422, "Actual readings can be added to daily forecasts only.")
    dates = {d["date"] for d in r.result.get("days", [])}
    seen = set()
    for d in body.days:
        k = d.date.isoformat()
        if k not in dates:
            raise HTTPException(422, f"{k} is not one of this forecast's days.")
        if d.date > _today():
            raise HTTPException(422, f"{k} has not happened yet. Add it after the day is over.")
        if k in seen:
            raise HTTPException(422, f"{k} appears twice.")
        seen.add(k)
    r.actuals = {d.date.isoformat(): round(d.kwh, 3) for d in body.days} or None
    r.actuals_at = utcnow() if body.days else None
    r.actuals_allow_training = bool(body.days) and body.allow_training
    db.commit()
    return {"actuals": r.actuals or {}, "actuals_allow_training": r.actuals_allow_training,
            "comparison": compare(r.result.get("days", []), r.actuals)}
