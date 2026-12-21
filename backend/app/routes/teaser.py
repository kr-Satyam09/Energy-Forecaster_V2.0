"""
The landing page's "try it now": a typical building of a chosen type in any city, for the next
7 days, with live weather. No account and nothing saved, so it is read-only and tightly rate-limited.
Sizes are ordinary ones for each type, so the numbers feel familiar; the page says they are typical.
"""
import datetime as dt

from fastapi import APIRouter, HTTPException, Query, Request

from .. import weather as W
from ..limiter import limiter

router = APIRouter(prefix="/api", tags=["teaser"])
DAYS = 7
# type in the URL -> (model category, a typical floor area in m²)
TYPES = {
    "office": ("Office", 1000.0),
    "school": ("Education", 2500.0),
    "shop": ("Retail & food", 300.0),
    "clinic": ("Healthcare", 1500.0),
    "hostel": ("Lodging & dormitory", 2000.0),
}


@router.get("/teaser")
@limiter.limit("10/minute")
def teaser(request: Request, lat: float = Query(ge=-90, le=90), lon: float = Query(ge=-180, le=180),
           type: str = Query("office", pattern="^(office|school|shop|clinic|hostel)$")):
    category, area = TYPES[type]
    pred = request.app.state.predictor
    start = dt.date.today()
    try:
        w = W.daily_weather(lat, lon, start, start + dt.timedelta(days=DAYS - 1),
                            timeout=request.app.state.settings.weather_timeout_s)
    except W.WeatherError:
        raise HTTPException(503, "The weather service isn’t answering right now. Please try again in a minute.")
    r = pred.forecast(category, area, None, w)
    return {
        "type": type, "category": category, "floor_area_m2": area,
        "days": [{k: d[k] for k in ("date", "kwh", "low", "high", "temp_max")} for d in r["days"]],
        "total_kwh": r["total_kwh"], "total_low": r["total_low"], "total_high": r["total_high"],
        "weather_attribution": W.ATTRIBUTION,
    }
