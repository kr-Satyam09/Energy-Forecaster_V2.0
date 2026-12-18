"""
Appliance planner: a bottom-up estimate (watts x hours x days), the way electricians size
a building's use. Works for any building, including houses and malls. For building types
the ML model knows, the total is cross-checked against similar real buildings.
"""
import calendar
import datetime as dt
import re

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy.orm import Session as DB

from ..db import get_db
from ..limiter import limiter
from ..models import Forecast, User
from ..security import require_user

router = APIRouter(prefix="/api", tags=["appliances"])
_CTRL = re.compile(r"[\x00-\x1f\x7f]")
EXTRA_TYPES = ["House", "Shopping mall", "Other building"]   # allowed here, not known to the ML model


class ApplianceIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1, max_length=60)
    watts: float = Field(gt=0, le=200_000)
    qty: int = Field(ge=1, le=10_000)
    hours_per_day: float = Field(ge=0, le=24)
    days_per_week: int = Field(7, ge=1, le=7)
    months: list[int] = Field(default_factory=lambda: list(range(1, 13)), min_length=1, max_length=12)

    @field_validator("name")
    @classmethod
    def _clean(cls, v):
        v = _CTRL.sub("", v).strip()
        if not v:
            raise ValueError("Give the appliance a name.")
        return v

    @field_validator("months")
    @classmethod
    def _months(cls, v):
        if any(m < 1 or m > 12 for m in v):
            raise ValueError("Months must be between 1 and 12.")
        return sorted(set(v))


class AppliancePlanIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str = Field("", max_length=80)
    building_type: str = Field(max_length=40)
    floor_area_m2: float | None = Field(None, ge=10, le=500_000)
    appliances: list[ApplianceIn] = Field(min_length=1, max_length=60)


def appliance_year(a: ApplianceIn, year: int) -> list[float]:
    """kWh for each month of the given year."""
    out = []
    for m in range(1, 13):
        if m not in a.months:
            out.append(0.0)
            continue
        days = calendar.monthrange(year, m)[1] * a.days_per_week / 7
        out.append(a.watts * a.qty * a.hours_per_day * days / 1000)
    return out


def estimate(body: AppliancePlanIn, pred) -> dict:
    year = dt.date.today().year
    per = [(a, appliance_year(a, year)) for a in body.appliances]
    monthly = [sum(v[i] for _, v in per) for i in range(12)]
    total = sum(monthly)
    breakdown = sorted(({"name": a.name, "qty": a.qty, "watts": a.watts, "kwh_year": round(sum(v), 1),
                         "share": (sum(v) / total) if total else 0.0} for a, v in per),
                       key=lambda x: -x["kwh_year"])
    result = {"mode": "appliances", "title": body.title.strip() or None, "category": body.building_type,
              "months": [{"month": i + 1, "kwh": round(k, 1)} for i, k in enumerate(monthly)],
              "total_kwh": round(total, 1), "breakdown": breakdown, "warnings": [], "cross_check": None}
    if total == 0:
        result["warnings"].append("All hours are zero, so the estimate is zero. Add the hours each appliance runs.")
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


@router.post("/appliances")
@limiter.limit("30/minute")
def appliance_plan(request: Request, body: AppliancePlanIn, db: DB = Depends(get_db), user: User = Depends(require_user)):
    pred = request.app.state.predictor
    if body.building_type not in pred.categories + EXTRA_TYPES:
        raise HTTPException(422, f"Unknown building type. Choose one of: {', '.join(pred.categories + EXTRA_TYPES)}.")
    result = estimate(body, pred)
    row = Forecast(user_id=user.id, kind="appliance", model_version="appliances-1", category=body.building_type,
                   floor_area_m2=body.floor_area_m2 or 0.0, location_label=result["title"], lat=0.0, lon=0.0,
                   start_date=dt.date.today(), days=365, used_bill=False, total_kwh=result["total_kwh"], result=result)
    db.add(row)
    db.commit()
    result["forecast_id"] = row.id
    return result
