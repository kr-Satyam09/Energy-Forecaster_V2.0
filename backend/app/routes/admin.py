import datetime as dt

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session as DB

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
        "users": count(User),
        "forecasts": count(Forecast),
        "forecasts_24h": count(Forecast, Forecast.created_at >= since),
        "forecasts_with_bill": count(Forecast, Forecast.used_bill.is_(True)),
        "by_category": dict(db.execute(select(Forecast.category, func.count()).group_by(Forecast.category)).all()),
        "feedback": count(Feedback),
        "feedback_training_opt_in": count(Feedback, Feedback.allow_training.is_(True)),
        "avg_rating": db.scalar(select(func.avg(Feedback.rating))),
    }
