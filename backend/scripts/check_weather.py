"""
Live check of the weather and place-search connection (needs internet).
Run from VS Code with the play button. Prints the place found and 7 days of weather.
"""
import datetime as dt
import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
from app import weather as W  # noqa: E402

places = W.geocode("Dehradun")
print("Place search:", places[0] if places else "no results")
p = places[0]
today = dt.date.today()
print(W.daily_weather(p["lat"], p["lon"], today - dt.timedelta(days=3), today + dt.timedelta(days=3)).round(1))
print("\nOK: weather connection works.")
