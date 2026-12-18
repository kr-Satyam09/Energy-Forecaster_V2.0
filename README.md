# Energy Forecaster v2

Daily electricity forecasts for non-residential buildings: schools and campuses, offices,
public buildings, shops and more.

> Free and non-commercial: a student portfolio project. No payments, ever.
>
> Work in progress. v1 (graded PBL, campus only): https://github.com/kr-Satyam09/Python_PBL

## Repository layout

```
backend/        FastAPI server: sign-in (email + Google), forecasts, yearly plans, feedback, account
frontend/       React website (Vite): landing, sign-in, app with forecast, plan, history, profile
ml/
  nonresidential/   BDG2 pipeline: build_daily.py -> prepare.py -> train.py
models/         the deployed model file and hourly profiles (other model files stay local)
docs/           model card, security checklist
reports/        evaluation metrics produced by training
data/           local only, never committed (raw + processed datasets)
```

## What it does

- **Forecast my building:** daily electricity for the next 1–14 days, using live weather (temperature
  and humidity) for the city. It's calibrated by last month's bill or 2–4 weeks of daily readings if given.
- **Plan a new building:** a yearly estimate, month by month, from last year's weather.
- **Appliance planner:** list appliances (watts × hours × days) for any building, including houses and
  malls. Units per month, a breakdown, and a check against similar real buildings.
- **Hour by hour:** typical hourly pattern for each building type, learned from the BDG2 hourly meters.
- **Bill in ₹:** enter the rate per unit (or slabs), fixed charge and tax from your bill. These are kept
  in your browser, not on the server.

## Results so far

Non-residential model `nonresidential-1.1.0`, tested only on buildings it never saw in training.
Each test uses the 30 days before a date to forecast the next 14 days, the way the app is used.
Details: [`docs/model_card_nonresidential.md`](docs/model_card_nonresidential.md).

| What the user gives | Daily error (WAPE) | Error on a week's total |
|---|---|---|
| Building type and size only | 58.3% | n/a |
| Last month's bill | 12.9% | 5.5% |
| 2–4 weeks of daily readings | 11.1% | 4.5% |

## Security

- No secrets are committed. Configuration uses environment variables; only `.env.example`
  (blank values) is tracked.
- Every push runs a gitleaks secret scan, the backend tests and a dependency audit.
- Full checklist: [`docs/security.md`](docs/security.md).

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

## Admin access

There is no built-in admin account or password. Create a normal account on the website, then
give it admin access from the server side:

```
cd backend
python scripts/make_admin.py you@example.com            # add admin
python scripts/make_admin.py you@example.com --remove   # remove admin
```

In production, admins can also be set with `ADMIN_EMAILS` (only for emails verified by Google sign-in).

## Backend setup and tests

```
cd backend
pip install -r requirements-dev.txt
copy .env.example .env        # then put a long random SECRET_KEY in .env
python -m pytest              # run the tests
```

Weather and place search: [Open-Meteo](https://open-meteo.com) (free for non-commercial use, CC BY 4.0).
