import datetime as dt

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session as DB

from ..accuracy import compare
from ..db import get_db
from ..models import Feedback, Forecast, User
from ..security import require_admin

router = APIRouter(prefix="/api/admin", tags=["admin"])


@router.get("/stats")
def stats(db: DB = Depends(get_db), _: User = Depends(require_admin)):
    """Aggregate counts only: no emails, comments or locations leave this endpoint."""
    since = dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=1)
    count = lambda m, *w: db.scalar(select(func.count()).select_from(m).where(*w))  # noqa: E731
    return {
        "users": count(User, User.is_demo.is_(False)),
        "demo_visitors_24h": count(User, User.is_demo.is_(True), User.created_at >= since),
        "forecasts": count(Forecast),
        "forecasts_24h": count(Forecast, Forecast.created_at >= since),
        "forecasts_with_bill": count(Forecast, Forecast.used_bill.is_(True)),
        "by_category": dict(db.execute(select(Forecast.category, func.count()).group_by(Forecast.category)).all()),
        "feedback": count(Feedback),
        "feedback_training_opt_in": count(Feedback, Feedback.allow_training.is_(True)),
        "avg_rating": db.scalar(select(func.avg(Feedback.rating))),
        "real_world": real_world(db),
    }


def real_world(db) -> dict:
    """Accuracy on real buildings, from the actual readings users entered (numbers only).
    The same measure as the model's published tests: WAPE = total |error| / total actual use."""
    by_mode: dict[str, list[float]] = {}
    checked = days = inside = 0
    for days_json, actuals in db.execute(select(Forecast.result, Forecast.actuals)
                                         .where(Forecast.kind == "forecast", Forecast.actuals.is_not(None))).all():
        c = compare(days_json.get("days", []), actuals)
        if not c or not c["total_actual"]:
            continue
        checked += 1
        days += c["n_days"]
        inside += c["inside_range"]
        t = by_mode.setdefault(days_json.get("mode", "typical"), [0.0, 0.0])
        t[0] += sum(abs(r["predicted"] - r["actual"]) for r in c["days"])
        t[1] += c["total_actual"]
    return {"forecasts_checked": checked, "days_checked": days,
            "inside_range_pct": round(inside / days * 100, 1) if days else None,
            "wape_pct_by_input": {m: round(a / b * 100, 1) for m, (a, b) in by_mode.items() if b}}


@router.get("/feedback")
def recent_feedback(db: DB = Depends(get_db), _: User = Depends(require_admin)):
    """Latest feedback to review. No emails or names: only what helps improve the model."""
    rows = db.execute(select(Feedback, Forecast.category, Forecast.kind)
                      .join(Forecast, Feedback.forecast_id == Forecast.id, isouter=True)
                      .order_by(Feedback.id.desc()).limit(30)).all()
    return {"items": [{"id": f.id, "created_at": f.created_at.isoformat(), "category": cat, "kind": kind,
                       "rating": f.rating, "actual_kwh": f.actual_kwh, "comment": f.comment,
                       "allow_training": f.allow_training} for f, cat, kind in rows]}
