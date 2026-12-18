"""
Test server for the browser tests: the real app and the built website, with weather and
place search replaced by fixed sample data (so tests need no internet and always give
the same numbers) and emails written to a file instead of being sent.

Usage:  python e2e/serve.py      (from the frontend folder, after `npm run build`)
"""
import datetime as dt
import os
import secrets
import sys
import tempfile

import numpy as np
import pandas as pd
import uvicorn

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.abspath(os.path.join(HERE, "..", "..", "backend")))
DB = os.path.join(tempfile.mkdtemp(), "e2e.db")
os.environ.update(SECRET_KEY=secrets.token_urlsafe(48), DATABASE_URL=f"sqlite:///{DB}", RATE_LIMIT="false",
                  APP_ORIGIN="http://127.0.0.1:8020", ENV="test")

from app import weather as W  # noqa: E402


def fake_weather(lat, lon, start, end, timeout=8.0, url=None):
    d = pd.date_range(start, end, freq="D")
    t = 24 + 8 * np.sin((d.dayofyear - 110) / 365 * 2 * np.pi) + np.sin(np.arange(len(d)))
    return pd.DataFrame({"temp_mean": t, "temp_min": t - 6, "temp_max": t + 7, "dew_mean": t - 9}, index=d.date)


W.daily_weather = fake_weather
W.last_year_weather = lambda lat, lon, timeout=15.0: fake_weather(lat, lon, dt.date.today() - dt.timedelta(days=371), dt.date.today() - dt.timedelta(days=7))
W.geocode = lambda q, timeout=8.0: [{"name": "Dehradun", "admin1": "Uttarakhand", "country": "India", "country_code": "IN", "lat": 30.32, "lon": 78.03}]


from app.main import create_app  # noqa: E402

if __name__ == "__main__":
    uvicorn.run(create_app(), host="127.0.0.1", port=8020, log_level="warning")
