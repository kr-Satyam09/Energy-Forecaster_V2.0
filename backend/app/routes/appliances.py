"""
Appliance planner: a bottom-up estimate, the way electricians size a building's use.
People choose appliances the way they would in a shop (an AC's size and star rating, a
fridge's litres), and the units come from BEE star-label data (see app/appliance_catalogue.py).
Works for any building, including houses and malls. For building types the ML model knows,
the total is cross-checked against similar real buildings.
"""
import calendar
import datetime as dt
import re

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from sqlalchemy.orm import Session as DB

from .. import appliance_catalogue as cat
from ..db import get_db
from ..limiter import limiter
from ..models import Forecast, User
from ..security import require_user

router = APIRouter(prefix="/api", tags=["appliances"])
_CTRL = re.compile(r"[\x00-\x1f\x7f]")
EXTRA_TYPES = ["House", "Shopping mall", "Other building"]   # allowed here, not known to the ML model


class ApplianceIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: str = Field(max_length=30)
    choice: dict[str, str] = Field(default_factory=dict, max_length=8)
    watts: float | None = Field(None, gt=0, le=200_000)      # only for lights and "something else"
    name: str = Field("", max_length=60)
    qty: int = Field(ge=1, le=10_000)
    use: float = Field(ge=0, le=100)        # hours a day, baths a day or washes a week, by kind
    days_per_week: int = Field(7, ge=1, le=7)
    months: list[int] = Field(default_factory=lambda: list(range(1, 13)), min_length=1, max_length=12)

    @field_validator("name")
    @classmethod
    def _clean(cls, v):
        return _CTRL.sub("", v).strip()

    @field_validator("months")
    @classmethod
    def _months(cls, v):
        if any(m < 1 or m > 12 for m in v):
            raise ValueError("Months must be between 1 and 12.")
        return sorted(set(v))

    @model_validator(mode="after")
    def _check(self):
        if self.kind not in cat.KINDS:
            raise ValueError(f"Unknown appliance '{self.kind}'.")
        unit = cat.KINDS[self.kind]["unit"]
        if unit == "hour" and self.use > 24:
            raise ValueError("Hours a day must be between 0 and 24.")
        if unit == "bath" and self.use > 30:
            raise ValueError("Use at most 30 baths a day per geyser.")
        if self.kind in cat.WATTS_KINDS:
            if self.watts is None:
                raise ValueError("Give the watts for lights or for 'something else'.")
        else:
            self.watts = None                   # watts come from the catalogue, never from the browser
            self.choice = cat.clean_choice(self.kind, self.choice)
        self.name = self.name or cat.KINDS[self.kind]["name"]
        return self


class AppliancePlanIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str = Field("", max_length=80)
    building_type: str = Field(max_length=40)
    floor_area_m2: float | None = Field(None, ge=10, le=500_000)
    appliances: list[ApplianceIn] = Field(min_length=1, max_length=60)


def _month_kwh(a: ApplianceIn, per_use: float, year: int, m: int) -> float:
    if m not in a.months:
        return 0.0
    days = calendar.monthrange(year, m)[1]
    unit = cat.KINDS[a.kind]["unit"]
    if unit == "always":
        return per_use * days * a.qty                                   # fridge: kWh a day, every day
    if unit == "wash_week":
        return per_use * a.use * days / 7 * a.qty                       # washes a week
    return per_use * a.use * days * a.days_per_week / 7 * a.qty        # hours or baths a day


def appliance_year(a: ApplianceIn, year: int, per_use: float | None = None) -> list[float]:
    """kWh for each month of the given year."""
    if per_use is None:
        per_use = cat.rate(a.kind, a.choice, a.watts)
    return [_month_kwh(a, per_use, year, m) for m in range(1, 13)]


def _stars(a: ApplianceIn, year: int):
    """Units a year for each star rating of this appliance, everything else unchanged."""
    rates = cat.star_rates(a.kind, a.choice)
    if not rates:
        return None
    key = cat.KINDS[a.kind]["star_key"]
    return {"current": a.choice[key],
            "kwh_year": {s: round(sum(appliance_year(a, year, r)), 1) for s, r in rates.items()}}


def estimate(body: AppliancePlanIn, pred) -> dict:
    year = dt.date.today().year
    per = [(a, appliance_year(a, year)) for a in body.appliances]
    monthly = [sum(v[i] for _, v in per) for i in range(12)]
    total = sum(monthly)
    breakdown = sorted(({"name": a.name, "kind": a.kind, "detail": cat.describe(a.kind, a.choice) if a.kind not in cat.WATTS_KINDS else f"{a.watts:g} W",
                         "qty": a.qty, "kwh_year": round(sum(v), 1), "months": [round(x, 2) for x in v],
                         "share": (sum(v) / total) if total else 0.0, "stars": _stars(a, year)} for a, v in per),
                       key=lambda x: -x["kwh_year"])
    result = {"mode": "appliances", "title": body.title.strip() or None, "category": body.building_type,
              "months": [{"month": i + 1, "kwh": round(k, 1)} for i, k in enumerate(monthly)],
              "total_kwh": round(total, 1), "breakdown": breakdown, "warnings": [], "cross_check": None}
    if total == 0:
        result["warnings"].append("Everything is set to zero use, so the estimate is zero. Add how long each appliance runs.")
    if body.building_type in pred.categories and body.floor_area_m2:
        t = pred.typical_yearly_per_m2(body.building_type)
        mine = total / body.floor_area_m2
        pos = "below" if mine < t["p10"] else "above" if mine > t["p90"] else "within"
        msg = {
            "below": "Lower than 9 out of 10 similar buildings. Check for missing loads such as lighting, cooling, pumps or equipment left on overnight.",
            "within": "Within the range of similar real buildings.",
            "above": "Higher than 9 out of 10 similar buildings. Check the hours and the number of high-power appliances such as ACs and heaters.",
        }[pos]
        result["cross_check"] = {"kwh_per_m2_year": round(mine, 1), "typical": {k: round(v, 1) for k, v in t.items()},
                                 "position": pos, "message": msg}
    elif body.building_type not in pred.categories:
        result["warnings"].append(f"There is no real-building comparison for '{body.building_type}' yet, "
                                  "so this estimate rests only on the appliances you entered.")
    return result


@router.get("/appliances/catalogue")
def catalogue():
    """The choices for each appliance and the units each choice uses (public, no sign-in)."""
    return cat.public_catalogue()


@router.post("/appliances")
@limiter.limit("30/minute")
def appliance_plan(request: Request, body: AppliancePlanIn, db: DB = Depends(get_db), user: User = Depends(require_user)):
    pred = request.app.state.predictor
    if body.building_type not in pred.categories + EXTRA_TYPES:
        raise HTTPException(422, f"Unknown building type. Choose one of: {', '.join(pred.categories + EXTRA_TYPES)}.")
    result = estimate(body, pred)
    row = Forecast(user_id=user.id, kind="appliance", model_version="appliances-2", category=body.building_type,
                   floor_area_m2=body.floor_area_m2 or 0.0, location_label=result["title"], lat=0.0, lon=0.0,
                   start_date=dt.date.today(), days=365, used_bill=False, total_kwh=result["total_kwh"], result=result)
    db.add(row)
    db.commit()
    result["forecast_id"] = row.id
    return result
