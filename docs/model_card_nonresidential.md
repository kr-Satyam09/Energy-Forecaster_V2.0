# Model card: non-residential buildings (`nonresidential-1.1.0`)

## What it does

Forecasts a building's **daily electricity use (kWh)** from its type, floor area,
the day's weather and the calendar. It covers non-residential building types:
education, office, recreation and assembly, public services, lodging and dormitory,
healthcare, retail and food, industrial and storage, and other.

**Not covered:** private houses, shopping malls, and buildings outside North America and
Europe, including India. None of these are in the training data.

## Design: level × shape

The prediction has two parts:

- **Level:** how much this building uses on a typical day, in kWh per m².
- **Shape:** how usage moves around that level with temperature, humidity, weekday and season.
  A gradient-boosting model (`HistGradientBoostingRegressor`) learns this part.

The split comes from the first evaluation. Building type, floor area and weather
**could not predict a new building's level**: R² on the log scale was about 0. Two
buildings of the same type and size can differ by 5× or more. So the level comes
from one of two places:

1. **The user's daily readings** (14–31 days). These also give the building's own weekday pattern.
2. **The user's bill** (a recent period's total kWh).
3. **Neither:** the median for that building category, shown with its 10th–90th percentile range.

## Data

- [Building Data Genome 2](https://github.com/buds-lab/building-data-genome-project-2):
  hourly electricity meters, 2016–2017, 19 sites in North America and Europe.
  Miller et al., *Scientific Data* 7, 368 (2020).
- Hourly readings are summed into daily totals. Days with fewer than 20 of 24 hours are dropped,
  and days with 20–23 hours are scaled up to 24.
- Weather comes from the same dataset, averaged per site per day. Its timestamps were checked
  and are in local time: the hottest hour falls between 14:00 and 16:00 at every site.

**Cleaning** (`ml/nonresidential/prepare.py`):

| Rule | Removed |
|---|---|
| Utility and Parking buildings | 26 buildings |
| Median annual use outside 10–2000 kWh/m² (likely partial meters or wrong floor area) | 37 buildings |
| Days below 0.1× or above 5× the building's median (outages, glitches) | 28,455 days |

Final dataset: **970,080 building-days, 1,489 buildings.**

Note: the day-level rule uses each building's own median, so evaluation is on
"normal operating days". The model does not try to predict outages.

## Evaluation: realistic use (headline numbers)

This is how the app is used. The **30 days just before a date** are known, either as a bill
total or as daily readings. The model forecasts the **next 14 days**. Dates roll every 28 days
through each building's record, giving 450,607 forecast days across 1,479 buildings,
all **unseen in training** (5-fold, grouped by building).

| What the user gives | Daily WAPE | Median error on a 7-day total |
|---|---|---|
| Repeat the 30-day average (baseline) | 13.8% | 5.4% |
| Last month's bill × model | **12.9%** | **5.5%** |
| Daily readings: model with the building's own weekday pattern, blended 50/50 with last week's values adjusted for weather | **11.1%** | **4.5%** |

| Category | Buildings | Baseline | Bill | Daily readings |
|---|---|---|---|---|
| Education | 584 | 11.2% | 10.7% | 8.5% |
| Office | 288 | 12.5% | 10.8% | 8.9% |
| Recreation & assembly | 189 | 18.8% | 18.0% | 16.5% |
| Public services | 164 | 15.7% | 14.3% | 13.6% |
| Lodging & dormitory | 147 | 12.8% | 12.1% | 11.1% |
| Other | 41 | 20.0% | 20.4% | 19.2% |
| Healthcare | 26 | 10.9% | 9.0% | 8.0% |
| Industrial & storage | 24 | 19.2% | 20.0% | 18.4% |
| Retail & food | 16 | 20.7% | 19.2% | 15.7% |

**How this differs from v1.0.0.** Version 1.0.0 reported 25.4% with a bill. That test used each
building's *first* 30 days and scored *every later day*, up to two years ahead. That's a much harder
task than the app's 1–14 days ahead, using last month's bill. The model is the same. The new test
matches the product.

**A leak caught during the evaluation.** The first run of the daily-readings baseline ("same weekday
last week") read days 8–14 from *inside* the forecast window, which a user would not have yet. It
scored 11.1%. Fixed to use only days before the forecast starts, it scores 12.0%. The numbers above
are from the fixed version, and `train.py` asserts the rule.

**Tried, not adopted: richer details without a bill.** Adding sub-type (such as "library" vs "office"),
number of floors and local climate to predict a building's level improved the no-bill daily error
from 58.2% to 52.0% on unseen buildings. On unseen *sites* (new cities, which is the case for most
users) it only went from 59.6% to 57.3%. It wasn't worth asking users for details they may not know.

## Evaluation: long horizon (v1.0.0 method, kept for comparison)

All results are 5-fold cross-validation **grouped by building**: every test building
is one the model never saw in training. A second run grouped by **site**, where the
model never saw the test city, gives similar results (see `reports/nonresidential_metrics.json`).

WAPE = total absolute error ÷ total actual use. Lower is better.
"Annual error" = median % error of each building's total over the test period.

### Without a bill

| Method | Daily WAPE | R² (log) | Annual error |
|---|---|---|---|
| Category median | 58.8% | 0.009 | 45.2% |
| Category × month median | 58.6% | 0.010 | 45.5% |
| Model (category level × shape) | 58.3% | 0.035 | 45.3% |

Without a bill, nothing beats the category median by much. The 10th–90th percentile
range shown to users contained **79%** of unseen buildings' true level (target 80%), so
the range is honest. The single number is not precise.

### With a 30-day bill

The first 30 days of each test building are used as its "bill". Results are scored on the remaining days.

| Method | Daily WAPE | R² (log) | Annual error |
|---|---|---|---|
| Repeat the 30-day average | 25.5% | 0.742 | 11.7% |
| Bill × category-month profile | 26.6% | 0.736 | 12.8% |
| **Bill × model shape** | **25.4%** | **0.773** | **11.5%** |

### By category (with bill, daily WAPE)

| Category | Buildings | Repeat average | Model |
|---|---|---|---|
| Education | 585 | 19.1% | 18.7% |
| Office | 288 | 22.3% | 21.4% |
| Recreation & assembly | 190 | 34.9% | 35.1% |
| Public services | 164 | 35.3% | 36.5% |
| Lodging & dormitory | 147 | 25.2% | 22.2% |
| Other | 41 | 40.9% | 47.1% |
| Healthcare | 26 | 22.5% | 21.6% |
| Industrial & storage | 24 | 30.6% | 30.7% |
| Retail & food | 16 | 35.0% | 35.5% |

## What the results mean

- **Recent usage does most of the work.** Without it, error is about 58% because same-type buildings differ hugely. With last month's bill it is about 13% for the next two weeks, and about 11% with daily readings.
- **The weather and calendar model adds a little on top.** It's clearest for lodging (25.2% → 22.2%),
  offices and education. For recreation, public services, retail and "other" it is no better
  than repeating the average, and for "other" it is worse.
- **Why the gain is small:** on buildings it hasn't seen (measured on one of the five folds), the shape model explains about 16% of
  day-to-day variation. A lookup table by category, weekday and month explains 9%. If we knew
  each building's own weekday and monthly pattern, it would explain about 49%. The gap is
  building-specific schedules (summer closures, weekend operation) that type and weather can't
  reveal. A likely second reason: BDG2 meters heating and cooling separately (steam, chilled
  water), so the electricity meter often isn't very sensitive to weather. This is an untested
  hypothesis.
- **Small categories are uncertain.** Retail & food (16 buildings), Industrial & storage (24) and
  Healthcare (26) have few buildings, so their numbers are noisy.

## Test on Indian buildings (I-BLEND, IIIT-Delhi)

The training data has no Indian buildings, so the deployed model was tested, unchanged, on seven
buildings of the IIIT-Delhi campus (I-BLEND, Rashid, Singh & Singh 2019), 2013–2017, with Delhi
weather from the Open-Meteo archive. `ml/india/evaluate_iblend.py` calls the website's own
`Predictor` the same way the app does: the 30 days before a date are given as a bill or as daily
readings, and the next 14 days are forecast. Start dates move 28 days at a time: 263 forecasts,
3,587 forecast days. Nothing from I-BLEND was used for training.

| What the user gives | India: daily WAPE | India: 7-day total | India: days inside the shown range | BDG2 test (for comparison) |
|---|---|---|---|---|
| Repeat the last 30-day average (baseline) | 17.7% | 8.8% | n/a | 13.8% |
| Last month's bill | **14.8%** | 7.4% | 73% | 12.9% |
| 2–4 weeks of daily readings | **12.6%** | 6.8% | 74% | 11.1% |

| Building | Model category | Baseline | Bill | Readings | Actual kWh/m²/yr | Model's typical range |
|---|---|---|---|---|---|---|
| Facilities | Office | 12.4% | 9.9% | 9.4% | 100 | 54–281 |
| Dining | Retail & food | 13.3% | 11.7% | 10.6% | 42 | 48–378 |
| Girls hostel | Lodging & dormitory | 14.2% | 11.7% | 11.2% | 35 | 46–176 |
| Boys hostel | Lodging & dormitory | 17.7% | 15.6% | 14.3% | 41 | 46–176 |
| Academic | Education | 20.1% | 15.6% | 11.7% | 43 | 33–338 |
| Library | Education | 32.0% | 28.5% | 23.0% | 32 | 33–338 |
| Lecture | Education | 27.3% | 25.3% | 21.1% | 7 | 33–338 |

What this shows:

- **It carries over to India, a little less accurately.** With a bill or readings the error is about
  2 points higher than on the BDG2 test, and the model still beats the baseline by 3 to 5 points in
  every building. The weather and weekday effects learned abroad still help in Delhi.
- **The shown ranges are a bit narrow for India:** 73–74% of days fall inside them, against the
  80% they are meant to cover. Widening them for places outside the training data is a possible next step.
- **Calendars matter.** Errors are highest for the Library and Lecture buildings, which follow the
  academic calendar (exams, semester breaks, holidays). The model knows weekends but not Indian
  holidays or term dates. Weekend days are also harder (18% error with a bill, against 14% on weekdays).
- **The no-bill estimate cannot be judged here.** Six of the seven buildings use central air
  conditioning that is metered separately, so their building meters miss most of the cooling
  (7–43 kWh/m² a year, far below normal). The "typical" estimate therefore looks wildly high (191%
  error), which says more about these meters than about the model. Facilities, the one building with
  its own window ACs, sits inside the model's typical range. Applying the training data's cleaning rule
  (drop buildings under 10 kWh/m² a year) removes only the Lecture building and leaves the results
  unchanged (bill 14.7%, readings 12.6%).
- **Limits of this test:** one campus, one city, 2013–2017, and mostly education and hostel buildings.
  Other Indian building types and climates are still untested.

Reproduce (the raw data stays local, in `data/`, and is never committed):

```
python ml/india/fetch_delhi_weather.py
python ml/india/build_iblend_daily.py
python ml/india/evaluate_iblend.py     # -> reports/india_iblend_metrics.json
```

## Hourly profiles

`ml/nonresidential/build_hourly_profiles.py` turns the hourly meters into a typical day for each
category. For every complete day it works out each hour's share of the day's total, averages these per
building (weekdays and weekends separately), then takes the median building, with the 25th–75th
percentile as a band. The app multiplies a forecast day's kWh by these shares. That's a typical
pattern for the category, not a forecast of this building's hours. Peaks: offices around 14:00,
dormitories around 21:00, recreation around 18:00.

## Intended use and limits

- For learning and rough planning. **Not for billing, procurement or engineering decisions.**
- The app warns when inputs fall outside the training range (`input_ranges` in the model file),
  and labels a category low confidence if it has under 30 buildings or a daily error above 17% with a bill.
- Trained on 2016–2017 data. Usage patterns may have changed since then.
- Tested in India on one campus only (see above). Holidays and term dates are not modelled.

## Next improvement

Daily readings are now supported (v1.1.0). Possible next steps: a model for houses (the REFIT dataset),
and learning each building's seasonal pattern from a year of monthly bills.

## Reproduce

```
python ml/nonresidential/build_daily.py   # raw BDG2 -> data/processed/bdg2_daily.parquet
python ml/nonresidential/train.py         # evaluation + models/nonresidential_model.joblib
```
