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
models/         the deployed model file (other model files stay local)
docs/           model card, security checklist
reports/        evaluation metrics produced by training
data/           local only, never committed (raw + processed datasets)
```

## Results so far

Non-residential model, tested on buildings it never saw in training. See
[`docs/model_card_nonresidential.md`](docs/model_card_nonresidential.md).

| Mode | Daily error (WAPE) | Annual error |
|---|---|---|
| Building type only (no bill) | 58.3% | 45.3% |
| With one month's bill | 25.4% | 11.5% |

## Data

- **Building Data Genome 2 (BDG2):** hourly meter data from 1,636 non-residential buildings,
  North America and Europe, 2016-2017. Miller et al., *Scientific Data* 7, 368 (2020).
  https://github.com/buds-lab/building-data-genome-project-2

Datasets are not stored in this repo. See `ml/nonresidential/build_daily.py` for how
the processed file is produced.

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

## Backend setup and tests

```
cd backend
pip install -r requirements-dev.txt
copy .env.example .env        # then put a long random SECRET_KEY in .env
python -m pytest              # run the tests
```

Weather and place search: [Open-Meteo](https://open-meteo.com) (free for non-commercial use, CC BY 4.0).
