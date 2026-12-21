"""
The landing page's "try it now": a typical 1,000 m² office in any city, for the next 7 days,
with live weather. No account and nothing saved, so it is read-only and tightly rate-limited.
"""
import datetime as dt

from fastapi import APIRouter, HTTPException, Query, Request

from .. import weather as W
from ..limiter import limiter

router = APIRouter(prefix="/api", tags=["teaser"])
CATEGORY, AREA_M2, DAYS = "Office", 1000.0, 7


@router.get("/teaser")
@limiter.limit("10/minute")
def teaser(request: Request, lat: float = Query(ge=-90, le=90), lon: float = Query(ge=-180, le=180)):
    pred = request.app.state.predictor
    start = dt.date.today()
    try:
        w = W.daily_weather(lat, lon, start, start + dt.timedelta(days=DAYS - 1),
                            timeout=request.app.state.settings.weather_timeout_s)
    except W.WeatherError:
        raise HTTPException(503, "The weather service isn’t answering right now. Please try again in a minute.")
    r = pred.forecast(CATEGORY, AREA_M2, None, w)
    return {
        "category": CATEGORY, "floor_area_m2": AREA_M2,
        "days": [{k: d[k] for k in ("date", "kwh", "low", "high", "temp_max")} for d in r["days"]],
        "total_kwh": r["total_kwh"], "total_low": r["total_low"], "total_high": r["total_high"],
        "weather_attribution": W.ATTRIBUTION,
    }
