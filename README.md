# Energy Forecaster v2

Daily electricity forecasts for different kinds of buildings: campuses, offices,
public buildings, retail and more.

> Work in progress. v1 (graded PBL, campus only): https://github.com/kr-Satyam09/Python_PBL

## Repository layout

```
ml/
  commercial/   BDG2 pipeline: build_daily.py -> prepare.py -> train.py
docs/           model cards (what each model can and cannot do)
reports/        evaluation metrics produced by training
data/           local only, never committed (raw + processed datasets)
models/         local only, never committed (trained model files)
```

## Results so far

Commercial model, tested on buildings it never saw in training. See
[`docs/model_card_commercial.md`](docs/model_card_commercial.md).

| Mode | Daily error (WAPE) | Annual error |
|---|---|---|
| Building type only (no bill) | 58.3% | 45.3% |
| With one month's bill | 25.4% | 11.5% |

## Data

- **Building Data Genome 2 (BDG2):** hourly meter data from 1,636 non-residential buildings,
  North America and Europe, 2016-2017. Miller et al., *Scientific Data* 7, 368 (2020).
  https://github.com/buds-lab/building-data-genome-project-2

Datasets are not stored in this repo. See `ml/commercial/build_daily.py` for how
the processed file is produced.

## Security

- No secrets are committed. Configuration uses environment variables; only `.env.example`
  (blank values) is tracked.
- Every push runs a gitleaks secret scan (`.github/workflows/secret-scan.yml`).
