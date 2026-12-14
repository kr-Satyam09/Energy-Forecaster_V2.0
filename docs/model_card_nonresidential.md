# Model card: non-residential buildings (`nonresidential-1.0.0`)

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

1. **The user's bill** (30 days of usage). This is the recommended mode.
2. **No bill:** the median for that building category, shown with its 10th–90th percentile range.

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

## Evaluation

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

- **The bill does most of the work.** Knowing one month of real usage cuts daily error from about 58% to about 25%.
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

## Intended use and limits

- For learning and rough planning. **Not for billing, procurement or engineering decisions.**
- The app should warn when inputs fall outside the training range (`input_ranges` in the model
  file), and should label Retail & food, Industrial & storage and Other as low confidence.
- Trained on 2016–2017 data. Usage patterns may have changed since then.

## Next improvement

Let users upload their own daily or monthly history, and fit that building's weekday and
seasonal pattern on top of the general shape. The oracle figure above (49% vs 16%) shows
this is where most of the remaining accuracy is.

## Reproduce

```
python ml/nonresidential/build_daily.py   # raw BDG2 -> data/processed/bdg2_daily.parquet
python ml/nonresidential/train.py         # evaluation + models/nonresidential_model.joblib
```
