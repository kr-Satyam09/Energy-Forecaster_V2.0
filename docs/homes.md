# Homes: the home forecaster

Flats and houses get their own model, trained on real Indian homes. The building model (BDG2) never saw a home, so it is not used for them.

## Data (kept in `data/`, never committed)

| Source | What | Homes | Period |
|---|---|---|---|
| eMARC, Prayas (Energy Group) ([about](https://prayaspune.org/peg/about-emarc)), processed data on Harvard Dataverse | whole-home meters, daily kWh, home type (no AC or geyser / geyser / AC) | 115 | 2018 to 2020, Maharashtra and Uttar Pradesh |
| IIT Bombay residential building ([figshare](https://figshare.com/s/a4aedbe2ae2aadc5618b)) | hourly meters in 3-bedroom flats, Powai, Mumbai (appliances not published) | 24 after cleaning | Dec 2016 to Jun 2018 |

Cleaning (`ml/homes/build_home_daily.py`): a day counts if the meter covered it (IIT Bombay: 22 of 24 hours); days under 0.2 kWh (meter off, or nobody home) or over 60 kWh are dropped; a home needs 60 good days. Result: **139 homes, 64,972 home-days**.

## Method (`ml/homes/train_home.py`)

LEVEL × SHAPE, like the building model.

- **Level:** a home's ordinary day. From the bill (units ÷ days) or daily readings; without them, the typical day for homes of the same type in that season (median of homes, each home counted once).
- **Shape:** a gradient-boosted tree learns how a day moves around the level: the weekday, the time of year, and (once weather is added) how much hotter or more humid the day is than the reference month. Target: log(day's kWh ÷ mean of the 30 days before).
- **Type:** any AC → "with AC"; a geyser but no AC → "with geyser"; otherwise "basic". The form asks for these; rooms only give the floor area.
- **Hour by hour:** each type's daily shape from eMARC's 15-minute data (`ml/homes/build_home_hourly.py`, `models/home_hourly.json`, percentages only).

## Honest test

Homes are split into 5 groups; each group is forecast by a model that never saw it. For every home, a 14-day forecast is made every 14 days from its own past 30 days only (what a monthly bill tells you), and compared with the meter. WAPE = total absolute error ÷ total use.

Weather in this version: **yes** (daily temperature and humidity from Open-Meteo for each home's district; `ml/homes/fetch_home_weather.py`).

| | Without a bill (typical) | "Last month again" (baseline) | With a bill |
|---|---|---|---|
| Daily error | 46.9% | 23.1% | **21.5%** |
| Error on the 14-day total | 44.5% | 16.9% | **15.2%** |

4,022 forecasts, 55,773 days.

Daily error by group:

| Group | Homes | Typical | Baseline | With a bill |
|---|---|---|---|---|
| basic | 73 | 49.0 | 21.3 | 19.4 |
| water heater | 22 | 45.6 | 18.6 | 18.8 |
| ac | 20 | 41.6 | 24.6 | 22.2 |
| unknown | 24 | 56.6 | 40.2 | 37.0 |
| summer | 132 | 48.2 | 26.1 | 24.1 |
| monsoon | 133 | 43.8 | 19.6 | 18.4 |
| winter | 136 | 48.6 | 22.1 | 20.8 |

The range shown is where the real day landed 8 times out of 10 in this test: with a bill 0.71× to 1.404× the forecast; without one 0.443× to 2.25×.

## What this means

- A single home's day is noisy: guests, a day out, a wash day. Even with a bill, about 1 unit in 5 is off on a given day; the 14-day total is closer.
- Without a bill, homes of the same type still differ about twofold, so the typical forecast is a starting point. A bill matters even more for homes than for buildings.
- **What weather added** (same test, without → with weather): daily error with a bill 22.2% → 21.5%; 14-day total 15.8% → 15.2%; summer 25.0% → 24.1%; homes with AC 23.2% → 22.2%. A real but modest gain: a home's day depends more on the people in it than on the weather.
- **Appliances:** the training homes are labelled only basic / with geyser / with AC, so only AC and water heating (geyser or immersion rod) choose the comparison group. A room heater is added from its power on cold days (2 kW, up to 4 hours on days averaging 10 °C or colder). The whole appliance list is also added up with the appliance planner's maths and shown beside the forecast as a second opinion; it is not validated against meters, so it does not replace the model.
- Next: learning from each home's own readings.
