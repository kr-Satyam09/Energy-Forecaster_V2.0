# Homes: the home forecaster

Flats and houses get their own model, trained on real Indian homes. The building model (BDG2) never saw a home, so it is not used for them.

## Data (kept in `data/`, never committed)

| Source | What | Homes | Period |
|---|---|---|---|
| eMARC, Prayas (Energy Group) | whole-home meters, daily kWh, home type (no AC or geyser / geyser / AC) | 115 | 2018 to 2020, Maharashtra and Uttar Pradesh |
| IIT Bombay (SEIL) residential building | hourly meters in 3-bedroom flats, Powai, Mumbai (appliances not published) | 24 after cleaning | Dec 2016 to Jun 2018 |

Cleaning (`ml/homes/build_home_daily.py`): a day counts if the meter covered it (IIT Bombay: 22 of 24 hours); days under 0.2 kWh (meter off, or nobody home) or over 60 kWh are dropped; a home needs 60 good days. Result: **139 homes, 64,972 home-days**.

## Method (`ml/homes/train_home.py`)

LEVEL × SHAPE, like the building model.

- **Level:** a home's ordinary day. From the bill (units ÷ days) or daily readings; without them, the typical day for homes of the same type in that season (median of homes, each home counted once).
- **Shape:** a gradient-boosted tree learns how a day moves around the level: the weekday, the time of year, and (once weather is added) how much hotter or more humid the day is than the reference month. Target: log(day's kWh ÷ mean of the 30 days before).
- **Type:** any AC → "with AC"; a geyser but no AC → "with geyser"; otherwise "basic". The form asks for these; rooms only give the floor area.
- **Hour by hour:** each type's daily shape from eMARC's 15-minute data (`ml/homes/build_home_hourly.py`, `models/home_hourly.json`, percentages only).

## Honest test

Homes are split into 5 groups; each group is forecast by a model that never saw it. For every home, a 14-day forecast is made every 14 days from its own past 30 days only (what a monthly bill tells you), and compared with the meter. WAPE = total absolute error ÷ total use.

Weather in this version: **not yet**. Weather files are fetched with `ml/homes/fetch_home_weather.py`; the next version adds them and this page will show the change.

| | Without a bill (typical) | "Last month again" (baseline) | With a bill |
|---|---|---|---|
| Daily error | 47.0% | 23.1% | **22.2%** |
| Error on the 14-day total | 44.3% | 16.9% | **15.8%** |

4,022 forecasts, 55,773 days.

Daily error by group:

| Group | Homes | Typical | Baseline | With a bill |
|---|---|---|---|---|
| basic | 73 | 49.0 | 21.3 | 20.5 |
| water heater | 22 | 45.6 | 18.6 | 18.7 |
| ac | 20 | 41.7 | 24.6 | 23.2 |
| unknown | 24 | 57.0 | 40.2 | 37.1 |
| summer | 132 | 48.2 | 26.1 | 25.0 |
| monsoon | 133 | 43.8 | 19.6 | 19.3 |
| winter | 136 | 48.7 | 22.1 | 20.7 |

The range shown is where the real day landed 8 times out of 10 in this test: with a bill 0.695× to 1.404× the forecast; without one 0.439× to 2.228×.

## What this means

- A single home's day is noisy: guests, a day out, a wash day. About 1 in 5 units off on a day is close to the floor without live meter data; the 14-day total is closer.
- Without a bill, homes of the same type still differ about twofold, so the typical forecast is a starting point. A bill matters even more for homes than for buildings.
- Next: weather features (AC homes in summer should gain most), then learning from each home's own readings.
