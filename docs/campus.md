# Campus: how full it is changes the forecast

Colleges and hostels use much less electricity in a semester break than in term. The building model (BDG2) knows the weekday and the weather but not how many students are around. This step adds that, learned from a real Indian campus, and shows every step of the work on a public page in the app: **How the model was built** (`/how-it-was-built`).

It is also the full version of the original PBL problem (#23): time of day, students present, temperature and the calendar, with cleaning, normalisation, EDA, PCA, forward and backward selection, and an honest evaluation.

## Data (kept in `data/`, never committed)

I-BLEND, IIIT-Delhi campus: minute-by-minute power for each building, WiFi connection counts every 10 minutes (used as "students present"), and the academic calendar (working day, high or low activity). Delhi daily weather from Open-Meteo.

Rashid, Singh & Singh (2019), *I-BLEND, a campus scale commercial and residential buildings electrical energy dataset*, figshare, https://doi.org/10.6084/m9.figshare.c.3893581.v1 (paper: https://doi.org/10.1038/sdata.2019.15).

Only aggregates are committed: `models/campus_report.json` (the numbers and charts on the public page) and `models/campus_factors.json` (the curves the app uses). A test checks that neither holds raw readings.

## Cleaning (`ml/campus/build_campus_hourly.py`)

- **Hourly kWh** from minute power; an hour counts if at least 30 minutes were measured.
- **Students present:** the mean of the 10-minute WiFi counts in the hour, if at least 3 of the 6 counts exist.
- **Removed:** spikes above Q3 + 5 × IQR for the building, and hours reading exactly zero (meter off).
- **Joined:** the calendar and Delhi weather by date; cooling degree-days = max(0, mean temperature − 24 °C).

| Building | Hours measured | With a people count | Spikes removed | Zero hours removed | Kept |
|---|---|---|---|---|---|
| Academic | 37,844 | 29,488 | 0 | 10 | 29,478 |
| Library | 28,574 | 19,904 | 0 | 0 | 19,904 |
| Dining | 33,588 | 26,260 | 0 | 0 | 26,260 |
| Facilities | 34,168 | 24,974 | 22 | 0 | 24,952 |
| Boys hostel | 27,801 | 19,378 | 0 | 0 | 19,378 |
| Girls hostel | 27,523 | 19,532 | 0 | 0 | 19,532 |
| Lecture | 37,844 | 25,388 | 5,968 | 18,768 | 652 (dropped) |

The Lecture building's meter was mostly zero or spiking, so it is left out (fewer than 2,000 good hours). **Result: 6 buildings, 139,504 building-hours.**

## Normalisation (learned from the training period only)

- Each building's kWh is divided by its own median hour, so a hostel and a library can share one model.
- Students present is divided by the building's 95th-percentile count (hourly) or its median term working day (daily), so 100% means "a normal term day".
- Time of day and month are turned into sine and cosine, so 23:00 sits next to 00:00.

## Split

Train: 16 Feb 2014 to 30 Jun 2016. Test: 1 Jul 2016 to 3 Nov 2017. Nothing from the test period is used for fitting, scaling or choosing features. Feature selection is scored on Jan–Jun 2016, held back from a Feb 2014–Dec 2015 fit.

## What the EDA showed

- Students present has the strongest link with use (correlation 0.42 with normalised kWh).
- Temperature, maximum temperature and cooling degree-days move together (0.89 to 0.98), so they carry mostly one piece of information.
- Weekend and working day are near opposites (−0.88).
- Use rises with students present. An hour near the usual peak uses about 2.5 times an almost empty hour in the academic building and the library, about 1.8 times in the hostels and 1.5 times in the dining hall.

## Choosing features

**PCA** on the 12 standardised numeric features: 6 components keep 90% of the variance. The first is weather and season, the second the calendar and students present, the third time of day.

**Forward selection** (11 feature groups, greedy, by WAPE): students present, building type, cooling degree-days, time of day, working day. The fifth step was the best (21.2%); adding more made it worse.

**Backward selection** (start with all, remove the one whose loss hurts least): humidity, academic activity, cooling degree-days, season, maximum temperature, weekend, students present, mean temperature, working day, building type. Time of day was kept to the end.

## Results on the test period

WAPE = total absolute error ÷ total use. Lower is better.

**Hour by hour**

| Method | WAPE |
|---|---|
| Same hour last week (baseline) | **15.9%** |
| Usual hour for the building (baseline) | 27.1% |
| Linear regression, all features | 24.7% |
| Gradient boosting, all features | 21.5% |
| … without students present | 22.7% |
| … without the calendar | 21.8% |
| … without weather | 22.6% |
| … without time of day | 22.6% |
| Gradient boosting on 6 principal components | 22.1% |
| Gradient boosting, 5 forward-selected features | 21.9% |
| Gradient boosting, all features + recent use | **15.5%** |
| … recent use, without students present | **15.2%** |

Honest reading: without knowing the building's recent level, every model loses to "same hour last week". Once recent use is added (what a bill or recent readings give), the model edges past the baseline, and students present adds nothing more at the hourly level, because last week's use already carries it. Summed to days, the hourly model with recent use gives **8.7%**.

**Day by day** (the app forecasts days)

| Method | WAPE |
|---|---|
| Flat: the building's usual term day (baseline) | 22.2% |
| Without students present | 17.4% |
| With students present | **15.4%** |

**The app's method with a bill** (2,394 building-days): last 4 weeks' average day, then × how full the building is now ÷ how full it was then.

| Method | WAPE |
|---|---|
| Last 4 weeks' average day (like a bill) | 14.5% |
| × students present (the app's method) | **10.2%** |

Caveat: this test used the real WiFi count. In the app, people choose a share (or a preset such as "Semester break"), which will be less exact.

**Leave one building out** (gradient boosting, all features; the building is never seen in training)

| Building | With students | Without |
|---|---|---|
| Academic | 25.0% | 27.7% |
| Boys hostel | 15.7% | 18.1% |
| Dining | 26.9% | 29.2% |
| Facilities | 27.3% | 26.8% |
| Girls hostel | 14.0% | 16.4% |
| Library | 36.8% | 37.5% |

Students present helps in 5 of 6 buildings. Not in Facilities, where few people work and pumps and plant set the load.

## Ranges

Quantile gradient boosting (10th and 90th percentile) gives an 80% range. Fitted to Dec 2015, it held only **57.7%** of real test hours. Conformalised quantile regression on Jan–Jun 2016 widens it by 0.078 (in median-hour units), which raises it to **74.2%**, still under the 80% target. Hostels are the hardest (65 to 69%).

## What it changed in the app (`campus-1.0.0`)

- A daily model with a monotonic constraint (more students never means less use) gives one curve per group: use relative to a normal term working day at 0 to 130% of the usual students.
  - Academic (with library): 50% present → 0.72, about 28% less.
  - Hostel: 50% → 0.73.
  - Dining: 50% → 0.87.
- **Presets** (medians from the calendar):

  | Group | Semester break (working day, low activity) | Holiday |
  |---|---|---|
  | Academic | 66% | 33% |
  | Hostel | 38% | 63% |
  | Dining | 36% | 35% |

- In "Forecast next days", Education and Lodging & dormitory buildings ask how full the building will be (Normal term / Semester break / Mostly empty, or a slider). With a bill or readings, they also ask how full it was then, and the forecast is scaled by curve(now) ÷ curve(then).
- The result says so in plain words: "Adjusted for 66% of the usual students: about 15% less than with 100% present."
- API: `students: {pct, bill_pct}` (0 to 130) in `POST /api/forecast`, accepted only for campus building types. `GET /api/campus-report` is public and returns the report the page draws.

## Limits

- One campus in Delhi, 2014 to 2017. Other climates, older buildings or campuses with central AC may respond differently.
- WiFi counts stand in for people. Phones left behind, or students without WiFi, are missed.
- The calendar is IIIT-Delhi's; the app uses presets, not your college's dates.
- Ranges reach 74%, not 80%.
- The adjustment applies only to Education and Lodging & dormitory buildings.

## Re-running

Needs I-BLEND in `data/raw/iblend/` and Delhi weather from `ml/india/fetch_delhi_weather.py`.

```
python ml/campus/build_campus_hourly.py     # writes data/processed/campus_hourly.parquet (local only)
python ml/campus/analyse_campus.py          # writes models/campus_report.json and models/campus_factors.json (about 2 minutes)
```
