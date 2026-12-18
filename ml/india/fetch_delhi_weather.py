"""
Download daily weather for the IIIT-Delhi campus (Aug 2013 to Dec 2017) from Open-Meteo's
archive, using the website's own weather code, so the test sees exactly the inputs the app uses.

Run from the repo folder, with .venv active (needs internet, takes under a minute):
    python ml/india/fetch_delhi_weather.py

Writes data/raw/iblend/delhi_weather.csv (data/ is gitignored, so it is never committed).
Weather data by Open-Meteo.com (CC BY 4.0).
"""
import datetime as dt
import os
import sys
import time

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "backend"))
import pandas as pd  # noqa: E402

from app import weather as W  # noqa: E402

LAT, LON = 28.5459, 77.2732          # IIIT-Delhi, Okhla Phase III, New Delhi
START, END = dt.date(2013, 8, 1), dt.date(2017, 12, 31)
OUT = os.path.join(ROOT, "data", "raw", "iblend", "delhi_weather.csv")


def main():
    parts = []
    for year in range(START.year, END.year + 1):
        a, b = max(START, dt.date(year, 1, 1)), min(END, dt.date(year, 12, 31))
        print(f"fetching {a} to {b} ...", flush=True)
        parts.append(W.daily_weather(LAT, LON, a, b, timeout=60, url=W.ARCHIVE_URL))
        time.sleep(1)                                  # be polite to a free service
    df = pd.concat(parts)
    df.index.name = "date"
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    df.round(3).to_csv(OUT)
    print(f"saved {len(df)} days to {OUT}")


if __name__ == "__main__":
    main()
