# Lumora: know tomorrow’s electricity, today

*Lumora* = lumen (light) + aurora (dawn): the light of tomorrow. The repository is still called Energy Forecaster V2.0. Free and non-commercial.

Daily electricity forecasts for homes and buildings in India: flats and houses, schools and
campuses, offices, shops, clinics and more, in English and Hindi.

> Free and non-commercial: a student portfolio project. No payments, ever.
>
> Work in progress. v1 (graded PBL, campus only): https://github.com/kr-Satyam09/Python_PBL

## Repository layout

```
backend/        FastAPI server: sign-in (email + Google), forecasts, yearly plans, feedback, account
frontend/       React website (Vite): landing, sign-in, app with forecast, plan, history, profile
ml/
  nonresidential/   BDG2 pipeline: build_daily.py -> prepare.py -> train.py
  india/            test on Indian buildings (I-BLEND, IIIT-Delhi): fetch weather -> build daily -> evaluate
  homes/            home model (eMARC + IIT Bombay)
  campus/           students present, EDA, PCA, feature selection (I-BLEND): build hourly -> analyse
models/         the deployed model file and hourly profiles (other model files stay local)
docs/           model card, campus study, security checklist, appliance data sources
reports/        evaluation metrics produced by training
data/           local only, never committed (raw + processed datasets)
```

## What it does

- **Forecast my building:** daily electricity for the next 1–14 days, using live weather (temperature
  and humidity) for the city. It's calibrated by last month's bill or 2–4 weeks of daily readings if given.
- **Plan a new building:** a yearly estimate, month by month, from last year's weather.
- **Appliance planner:** choose appliances the way you would in a shop (an AC's size and BEE star
  rating, a fridge's litres, a TV's screen size). No watts to type, except for lights. Works for any
  building, including houses and malls. Units per month, a breakdown, a "which star rating saves more"
  comparison in units and ₹, and a check against similar real buildings. Every figure is sourced in
  [`docs/appliance_sources.md`](docs/appliance_sources.md).
- **Charts:** daily forecasts as a line with a likely-range band; month by month as bars for units
  with the ₹ bill (or temperature) as a line on a second axis; hour by hour as a smooth curve.
- **Read a bill from a photo or PDF:** in "Is my bill normal?" and in the forecast's bill step, pick a
  photo or PDF of the bill. It is read **inside the browser** (Tesseract OCR for photos, pdf.js for
  PDFs, English and Hindi labels), so the bill is never uploaded. The units, bill period and amount are
  shown next to the picture, marked "looks right" or "please check", and filled in only when you
  press "Use these". Password-locked e-bills can be opened with their password, which also stays on
  the device. How it works and its limits: [`docs/bill_reading.md`](docs/bill_reading.md).
- **Listen:** every result's summary has a Listen button. Watt reads it aloud in English or Hindi with
  a voice on the device, highlighting the paragraph being read, with Pause, Stop, normal or faster speed and a
  choice of voice (in Chrome: Google's US English, UK English Female and UK English Male; on other
  browsers and phones, the device's own English voices; online voices are marked). Words are said the Indian way ("geyser" as gee-zer, "AC" as A C).
- **Checks that the numbers make sense:** a page that isn't a bill is recognised as such, and units
  that can't be right for the building (say, 1 unit in a month for a home) get a warning as you type
  and a "please check these units" result instead of a confident wrong answer.
- **Is my bill normal?** Enter the units and dates from an electricity bill (or read them from a photo). Homes are compared with
  116 real Indian homes measured daily by Prayas (Energy Group)'s eMARC meters (Maharashtra and
  Uttar Pradesh, 2018–2020), matched on AC and geyser ownership and season; other buildings with the
  model's typical use per m². With an appliance list, it shows how much of the bill the appliances
  explain and the likely reasons for the rest. Details: [`docs/bill_check.md`](docs/bill_check.md).
- **Made for beginners:** the home page asks "What would you like to do?" in plain words, with a
  two-question helper; every result opens with a plain-language summary and Watt reacting to it
  (cheering, worried, or fanning himself before a heatwave); a one-minute guide before sign-up or the
  demo; a floor-area helper (length × width × floors); a bottom bar with a "More" menu on phones.
- **Try the demo:** one click from the home page, no email or password. Everything works, and the
  demo account with all its data is deleted at sign-out or after 24 hours.
- **Forecast vs actual:** after the days pass, enter what the meter read and see how close the
  forecast was, day by day, using the same error measure as the model's tests. The admin page shows
  the accuracy across all users (numbers only).
- **Hour by hour:** typical hourly pattern for each building type, learned from the BDG2 hourly meters.
- **Accounts:** email and password or Google, change password, sign out of all devices,
  and download or delete your data. There is no email reset link on purpose: emailing any user
  needs a paid, verified domain, and this is a free student project. Forgotten passwords are
  covered by Google sign-in or by the admin (see below).
- **Bill in ₹:** enter the rate per unit (or slabs), fixed charge and tax from your bill. These are kept
  in your browser, not on the server. Every result can then be shown in units or in ₹ with one switch.
- **हिंदी:** menus, the home page, the guide, the questions in each form, the result summaries and the
  bill check can be shown in Hindi (one button in the menu, or in Settings). Words people already use,
  like AC, kWh and unit, stay as they are.
- **Printable report:** "Print or save as PDF" on any result gives a clean light page with a title,
  the date, the numbers, the charts and the limits of the estimate.
- **Landing page:** a dark "night" opening with a moving 3D dotted landscape, four real numbers that
  count up, and a grid of tiles that each show a feature in motion (the forecast tile uses a live
  7-day forecast for a typical office in Dehradun). All motion stops in calm mode or with "reduce motion".
- **Count the rooms, not square metres:** every size question starts with rooms (bedrooms, hall,
  kitchen for a home; classrooms and labs for a school; desks and cabins for an office…). The area,
  walls and corridors included, is worked out for you. Details: [`docs/rooms.md`](docs/rooms.md).
- **Homes:** choose "Home", count the rooms and say how many ACs and geysers. A separate home model,
  trained on 139 real Indian homes and flats (eMARC and IIT Bombay), forecasts each day, with an
  hour-by-hour shape from Indian homes. Details and honest test results: [`docs/homes.md`](docs/homes.md).
  The appliance planner can also write the appliance list from your rooms.
- **Wide screens used well:** forms have a side panel with your answers so far and a tip; settings
  and profile use two columns; sign out is always visible at the bottom of the menu.
- **How full the campus is:** for colleges and hostels, the forecast asks how many students will be
  around (Normal term, Semester break, Mostly empty, or a slider). Learned from the IIIT-Delhi campus:
  half the students meant about 28% less electricity in the academic buildings. Details: [`docs/campus.md`](docs/campus.md).
- **How the model was built:** a public page (`/how-it-was-built`, linked from the home page) that shows
  the data, cleaning, normalisation, charts from the EDA, PCA, forward and backward feature selection,
  honest test results (including where a simple baseline wins) and the limits. Every chart has a
  "Show the numbers" table.
- **Split a bill:** share a bill between flatmates or hostel roommates equally, by days stayed, or by use
  (each person's own AC and heater hours). Whole rupees that add up to the bill, and "Copy for
  WhatsApp". Runs on the device; names are never sent to the server.
- **Rates from your electricity company:** fill in the slab rates and fixed charge for UPCL
  (Uttarakhand), UP urban, Delhi (DERC) or MSEDCL (Maharashtra) home tariffs with one choice. Each shows
  its tariff order. Duty, fuel surcharge and subsidies are not included; check them on your bill.
- **Carbon footprint:** every result shows the CO₂ from the grid, at India's average of 0.675 kg per unit
  (Central Electricity Authority, CO₂ Baseline Database v22.0, 2025-26).
- **Unusual day alert:** in "Forecast vs actual", a day where the meter read far above the likely range
  is flagged, with a hint (an AC, heater, pump or geyser left on?).
- **Compare two results:** in History, pick any two results and see them side by side (units a day, a
  month, ₹ and CO₂) with a chart.
- **Download CSV:** any result can be saved as a CSV file for Excel or Google Sheets.
- **Motion with a purpose:** a short welcome after signing in, steps that slide the way you are going,
  choices that answer with a small pop, results that arrive in order. Calm mode in Settings, or
  "reduce motion" on the device, turns all of it off.

## Results so far

Non-residential model `nonresidential-1.1.0`, tested only on buildings it never saw in training.
Each test uses the 30 days before a date to forecast the next 14 days, the way the app is used.
Details: [`docs/model_card_nonresidential.md`](docs/model_card_nonresidential.md).

| What the user gives | Daily error (WAPE) | Error on a week's total |
|---|---|---|
| Building type and size only | 58.3% | n/a |
| Last month's bill | 12.9% | 5.5% |
| 2–4 weeks of daily readings | 11.1% | 4.5% |

### On Indian buildings

The model learned from buildings in North America and Europe (BDG2). To check how it does in India,
`ml/india/` runs the website's own prediction code on the seven IIIT-Delhi campus buildings in
I-BLEND (2013–2017), with Delhi weather from Open-Meteo. Nothing from I-BLEND was used in training.

| What the user gives | India (7 buildings, 263 forecasts) | BDG2 test |
|---|---|---|
| Repeat last month's average (baseline) | 17.7% | 13.8% |
| Last month's bill | **14.8%** | 12.9% |
| 2–4 weeks of daily readings | **12.6%** | 11.1% |

It carries over with about 2 points more error, and still beats the baseline in every building.
Academic-calendar buildings (library, lecture halls) are hardest, because holidays and term dates are not
modelled. Details and limits: [model card](docs/model_card_nonresidential.md#test-on-indian-buildings-i-blend-iiit-delhi).

The raw data is never committed: download it from the links below into `data/raw/iblend/`, then:

```
python ml/india/fetch_delhi_weather.py     # Delhi weather, 2013-2017 (needs internet)
python ml/india/build_iblend_daily.py      # minute readings -> daily kWh per building
python ml/india/evaluate_iblend.py         # writes reports/india_iblend_metrics.json
python ml/india/build_household_norms.py   # eMARC -> models/household_norms.json (bill check)
python ml/campus/build_campus_hourly.py    # I-BLEND hourly + students present + calendar (local only)
python ml/campus/analyse_campus.py         # models/campus_report.json and campus_factors.json
```

Data: Rashid, Singh & Singh (2019), *I-BLEND, a campus scale commercial and residential buildings
electrical energy dataset*, figshare, https://doi.org/10.6084/m9.figshare.c.3893581.v1
(paper: https://doi.org/10.1038/sdata.2019.15).

### On a campus, with students present

`ml/campus/` uses I-BLEND's hourly meters, WiFi counts (students present) and academic calendar for
6 IIIT-Delhi buildings: trained on Feb 2014 to Jun 2016, tested on Jul 2016 to Nov 2017.
Full method and every table: [`docs/campus.md`](docs/campus.md), or the app's "How the model was built" page.

| Day by day, with a bill (2,394 building-days) | Daily error (WAPE) |
|---|---|
| Last 4 weeks' average day | 14.5% |
| × how full the building is (the app's method) | **10.2%** |

Honest notes: this test used the real WiFi count, so a guessed share in the app will be less exact.
Hour by hour, "same hour last week" (15.9%) beats every model that doesn't know the building's recent use;
with recent use, gradient boosting reaches 15.2 to 15.5%. The 80% ranges hold 74% of real hours after
calibration.

### On Indian homes

Home model `home-1.0.0` (with weather), tested on homes it never saw: 139 homes, a 14-day
forecast every 14 days from each home's past 30 days.

| | Daily error | 14-day total |
|---|---|---|
| Without a bill (typical for the home's type and season) | 46.9% | 44.5% |
| Baseline: "last month again" | 23.1% | 16.9% |
| With last month's bill | **21.5%** | **15.2%** |

## Security

- No secrets are committed. Configuration uses environment variables; only `.env.example`
  (blank values) is tracked.
- Every push runs a gitleaks secret scan, the backend tests and a dependency audit.
- Full checklist: [`docs/security.md`](docs/security.md).

## Running it live

Free hosting: Render (website and API in one Docker container) and Neon (Postgres), both in
Singapore. Step by step, with backups and Google sign-in: [`docs/deploy.md`](docs/deploy.md).

- `GET /api/health` checks the database too, so Render restarts the app if it can't reach it.
- Logs are one JSON line per request (request ID, method, path, status, time). They never contain
  emails, places, cookies or IP addresses. Every response carries an `X-Request-ID` to match a
  user's report with the log line.
- The free plan sleeps after 15 idle minutes and takes about a minute to wake. The site shows a
  "Waking up the server…" notice and retries for up to 90 seconds, instead of an error.

## Run it locally

Two terminals, both from the repo folder with `.venv` active.

**Terminal 1, the API:**
```
cd backend
python run_dev.py             # http://127.0.0.1:8000/docs
```

**Terminal 2, the website:**
```
cd frontend
npm install                   # first time only
npm run dev                   # open http://localhost:5173
```

## Tests

```
cd backend && python -m pytest            # API, security, migrations, live basics
cd frontend && npm test                   # bill maths, slab presets, bill split, bill reading, Listen text, retries
cd frontend && npm run build && python e2e/serve.py    # then, in a second terminal:
cd frontend && npm run e2e                # browser walk-through + accessibility check
```

All of these run on GitHub on every push.

## Database changes

The API upgrades the database itself on start-up (Alembic, in `backend/migrations/`). To change a
table: edit `app/models.py`, then add a migration with `alembic revision -m "what changed"` and write
the change in it. A test fails if the models and migrations ever disagree.

## Admin access

There is no built-in admin account or password. Create a normal account on the website, then
give it admin access from the server side:

```
cd backend
python scripts/make_admin.py you@example.com            # add admin
python scripts/make_admin.py you@example.com --remove   # remove admin
```

In production, admins can also be set with `ADMIN_EMAILS` (only for emails verified by Google sign-in).

## Someone forgot their password

Google accounts never need this. For an email-and-password account, the admin sets a temporary
password from the server side. It is typed at a hidden prompt, never on the command line:

```
cd backend
python scripts/reset_password.py user@example.com
```

Their devices are all signed out. Ask them to change the password in Settings after signing in.

## Backend setup and tests

```
cd backend
pip install -r requirements-dev.txt
copy .env.example .env        # then put a long random SECRET_KEY in .env
python -m pytest              # run the tests
```

Weather and place search: [Open-Meteo](https://open-meteo.com) (free for non-commercial use, CC BY 4.0).
