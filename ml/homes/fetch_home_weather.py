"""
Download daily weather for the places where the home datasets were recorded, from Open-Meteo's
archive, using the website's own weather code (so training sees the same inputs the app uses).

  eMARC (Prayas): Pune city, rural Pune district, Aurangabad, rural Kanpur, Gonda  (2018-2020)
  IIT Bombay apartments: Powai, Mumbai                                            (2016-2018)

The eMARC data names districts, not exact villages, so the rural points are district-level
estimates; daily temperature changes little over that distance.

Run from the repo folder, with .venv active (needs internet, takes 1 to 2 minutes):
    python ml/homes/fetch_home_weather.py

Writes data/raw/homes/weather_<place>.csv (data/ is gitignored, so it is never committed).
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

D = dt.date
PLACES = {   # name: (lat, lon, first day, last day)
    "pune_city": (18.5204, 73.8567, D(2018, 1, 1), D(2020, 6, 30)),
    "pune_rural": (18.5500, 74.1000, D(2019, 2, 1), D(2020, 6, 30)),
    "aurangabad": (19.8762, 75.3433, D(2019, 6, 1), D(2020, 6, 30)),
    "kanpur_rural": (26.4000, 80.0500, D(2019, 3, 1), D(2020, 6, 30)),
    "gonda": (27.1339, 81.9620, D(2019, 3, 1), D(2020, 6, 30)),
    "mumbai_powai": (19.1334, 72.9133, D(2016, 12, 1), D(2018, 6, 30)),
}
OUT = os.path.join(ROOT, "data", "raw", "homes")


def fetch(lat, lon, start, end):
    parts = []
    for year in range(start.year, end.year + 1):
        a, b = max(start, D(year, 1, 1)), min(end, D(year, 12, 31))
        for attempt in range(3):
            try:
                parts.append(W.daily_weather(lat, lon, a, b, timeout=60, url=W.ARCHIVE_URL))
                break
            except W.WeatherError as e:
                if attempt == 2:
                    raise
                print(f"  retrying after: {e}", flush=True)
                time.sleep(5)
        time.sleep(1)                                    # be polite to a free service
    return pd.concat(parts)


def main():
    os.makedirs(OUT, exist_ok=True)
    for name, (lat, lon, a, b) in PLACES.items():
        path = os.path.join(OUT, f"weather_{name}.csv")
        if os.path.exists(path):
            print(f"{name}: already there, skipping")
            continue
        print(f"{name}: {a} to {b} ...", flush=True)
        df = fetch(lat, lon, a, b)
        df.index.name = "date"
        df.round(3).to_csv(path)
        print(f"  saved {len(df)} days to {path}")
    print("done. Send the six weather_*.csv files from data/raw/homes back.")


if __name__ == "__main__":
    main()
