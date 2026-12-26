"""
"Is my bill normal?": one bill, compared with homes or buildings like it, and optionally with
the user's own appliance plan. Saved to history like the other tools.
"""
import datetime as dt
import math

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy.orm import Session as DB

from .. import billcheck as B
from ..db import get_db
from ..limiter import limiter
from ..models import Forecast, User
from ..security import require_user

router = APIRouter(prefix="/api", tags=["bill check"])
Z = {10: -1.2816, 25: -0.6745, 50: 0.0, 75: 0.6745, 90: 1.2816}


class BillIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    building: str = Field("home", pattern="^(home|other)$")
    units: float = Field(gt=0, le=100_000_000)               # kWh on the bill
    start_date: dt.date
    end_date: dt.date
    amount: float | None = Field(None, gt=0, le=1_000_000_000)  # ₹, optional
    has_ac: bool = False
    has_geyser: bool = False
    category: str | None = Field(None, max_length=40)        # other buildings only
    floor_area_m2: float | None = Field(None, gt=0, le=2_000_000)
    plan_id: int | None = None                                # a saved appliance estimate to compare with

    @model_validator(mode="after")
    def _check(self):
        days = (self.end_date - self.start_date).days + 1
        if days < 7 or days > 92:
            raise ValueError("The bill period should be 7 to 92 days (one to three months).")
        if self.end_date >= dt.date.today() + dt.timedelta(days=1):
            raise ValueError("The bill period can’t end in the future.")
        if self.start_date < dt.date.today() - dt.timedelta(days=3 * 366):
            raise ValueError("Use a bill from the last three years.")
        if self.building == "other" and (not self.category or not self.floor_area_m2):
            raise ValueError("For a building other than a home, give its type and floor area.")
        return self


@router.post("/bill-check")
@limiter.limit("30/minute")
def bill_check(request: Request, body: BillIn, db: DB = Depends(get_db), user: User = Depends(require_user)):
    pred = request.app.state.predictor
    days = (body.end_date - body.start_date).days + 1
    per_day = body.units / days
    home = body.building == "home"

    if home:
        home_type = "ac" if body.has_ac else "water_heater" if body.has_geyser else "basic"
        n = request.app.state.norms
        q = n.per_day(home_type, body.start_date, days)
        compared = {"kind": "home", "type": home_type, "label": n.data["types"][home_type]["label"],
                    "homes": q["homes"], "source": n.data["source"], "source_url": n.data["source_url"]}
        category = "House"
    else:
        if body.category not in pred.categories:
            raise HTTPException(422, f"Unknown building type. Choose one of: {', '.join(pred.categories)}.")
        t = pred.typical_yearly_per_m2(body.category)            # p10, p50, p90 kWh per m2 a year
        lo, mid, hi = (math.log(t[k] * body.floor_area_m2 / 365) for k in ("p10", "p50", "p90"))
        q = {}
        for p, z in Z.items():                                     # lognormal in between the known percentiles
            q[f"p{p}"] = math.exp(mid + z * ((hi - mid) if z >= 0 else (mid - lo)) / 1.2816)
        q["seasons"] = []
        compared = {"kind": "building", "category": body.category, "floor_area_m2": body.floor_area_m2,
                    "source": "BDG2: 1,489 buildings in North America and Europe, typical year"}
        category = body.category
        home_type = None

    pos = B.position(per_day, q)
    out = {
        "building": body.building, "category": category, "start_date": body.start_date.isoformat(),
        "end_date": body.end_date.isoformat(), "days": days, "units": round(body.units, 1),
        "per_day": round(per_day, 2), "per_month": round(per_day * B.DAYS_PER_MONTH, 1),
        "amount": body.amount, "rate": round(body.amount / body.units, 2) if body.amount else None,
        "home_type": home_type, "position": round(pos), "verdict": B.verdict(pos),
        "typical_per_month": {k: round(v * B.DAYS_PER_MONTH, 1) for k, v in q.items() if k.startswith("p")},
        "seasons": q.get("seasons", []), "compared_with": compared, "plan": None,
    }
    out["warnings"] = B.plausibility(per_day, home, body.floor_area_m2)
    out["check_units"] = bool(out["warnings"])

    breakdown = []
    gap = None
    if body.plan_id is not None:
        plan = db.get(Forecast, body.plan_id)
        if not plan or plan.user_id != user.id or plan.kind != "appliance":
            raise HTTPException(404, "Appliance estimate not found.")
        pu = B.plan_units(plan.result, body.start_date, days)
        gap = (body.units - pu) / body.units
        breakdown = plan.result.get("breakdown", [])
        out["plan"] = {"id": plan.id, "title": plan.result.get("title") or plan.location_label, "units": round(pu, 1),
                       "gap_units": round(body.units - pu, 1), "gap_pct": round(gap * 100, 1)}
    out["reasons"] = B.reasons(gap, breakdown, out["seasons"], home, high=out["verdict"] in ("a_bit_high", "high"))

    row = Forecast(user_id=user.id, kind="bill", model_version="billcheck-1", category=category,
                   floor_area_m2=body.floor_area_m2 or 0.0, location_label=None, lat=0.0, lon=0.0,
                   start_date=body.start_date, days=days, used_bill=True, total_kwh=round(body.units, 1), result=out)
    db.add(row)
    db.commit()
    out["forecast_id"] = row.id
    return out
