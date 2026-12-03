# Rehabilitation Progress Analytics

**An interactive demonstration of movement-performance monitoring, longitudinal analytics, and predictive modeling.**

> **Demonstration application.** All patient records and measurements are synthetic and do not represent real individuals, clinical trials, or validated clinical outcomes. This is an independent technical proof of concept. It is not a product of, affiliated with, or based on data from any company, and it is not a diagnostic or treatment tool.

- **Live app:** https://rehab-progress-analytics.vercel.app · **Source:** https://github.com/bhagi-linga03/rehab-progress-analytics
- **Stack:** Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · Recharts · Lucide · PapaParse · Python (NumPy, pandas, scikit-learn) for offline data generation and model reference
- **No backend, no external APIs, no API keys.** All analysis, including model training on uploaded files, runs in the browser.

## What it does

| Section | What you can do |
|---|---|
| **Dashboard** | KPIs calculated from the filtered data: participants, sessions, average completion, duration and consistency, and participants with a statistically downward completion trend. Weekly trends, exercise breakdown, distribution. Date / exercise / participant filters, reset, and CSV export. |
| **Participants** | Search, filter by exercise, sort any column, export, and open a participant. |
| **Participant Analysis** | Session-by-session completion, accuracy, ROM, consistency/variability, duration/reps. OLS trend with 95% CI per metric, first-3 vs last-3 comparison, monitoring observations, and full session history. |
| **Predictive Analytics** | Ridge regression for next-session completion, re-trained in the browser. Hold-out and grouped-CV metrics against naive baselines, predicted-vs-actual plot, out-of-fold predictions, next-session forecast with an empirical 80% interval, coefficients, and permutation importance. |
| **Trend Monitoring** | Six transparent rules with adjustable thresholds. Every observation states why it was raised. |
| **Data Quality** | Weighted quality score with the visible calculation, issue log filterable by type and severity, and an inspector for each source row. |
| **Data & Upload** | Upload a CSV (validated, previewed, then analysed locally), switch between sample and uploaded data, download the sample CSV or an empty template. |
| **Methodology** | Data generation, features, algorithm, split, metrics, rules, limitations, architecture diagram, and data dictionary. |

## Data science techniques
- Synthetic longitudinal data generation with hidden trajectory archetypes and documented feature relationships
- Data validation and cleaning: schema checks, strict date parsing, range checks, duplicate detection, ID normalisation, change detection, and a composite quality score
- Longitudinal statistics: OLS slopes with t-based 95% confidence intervals and within-subject baseline comparison
- Leakage-free feature engineering: lagged values, rolling means, recent slope, normalised ROM, and one-hot exercise type
- Ridge regression (closed form) with train-only imputation and scaling
- Participant-level hold-out and 4-fold grouped cross-validation, MAE/RMSE/R², and naive baselines
- Empirical prediction intervals from out-of-fold residuals
- Explainability through standardised coefficients and seeded permutation importance
- Rule-based anomaly and trend monitoring against each participant's own history (z-scores, SD-scaled thresholds, gap detection)
- Cross-language reproducibility: the TypeScript model matches scikit-learn to 1e-6, enforced by unit tests

### Model results on the synthetic sample (hold-out: 6 unseen participants, 46 predictions)

| Method | MAE | RMSE | R² |
|---|---|---|---|
| Ridge regression | **6.51** | 8.94 | 0.135 |
| Next = current session | 7.40 | 10.35 | −0.158 |
| Next = mean of last 3 | 6.73 | 9.09 | 0.106 |

4-fold grouped CV MAE: 5.80 ± 0.89. The improvement over the baselines is modest, and the small hold-out set makes these figures indicative only. The app displays these caveats next to the metrics.

## Project structure
```
scripts/
  generate_dataset.py         # synthetic data generator (seeded)
  train_reference_model.py    # scikit-learn reference model -> src/data/reference_model.json
public/data/sample_sessions.csv
src/
  lib/                        # framework-free analytics engine
    schema.ts                 # single source of truth for columns, ranges, labels
    ingest.ts                 # CSV parsing, validation, data quality, cleaning
    analytics.ts              # filters, aggregates, trends
    monitoring.ts             # rule-based trend monitor
    model.ts                  # features, ridge regression, evaluation
    stats.ts, export.ts
  context/DataContext.tsx     # active dataset, filters, derived analytics
  components/                 # UI primitives, shell, charts, page views
  app/                        # routes
tests/pipeline.test.ts        # ingestion, analytics, monitoring, sklearn parity
docs/DATA_DICTIONARY.md
docs/METHODOLOGY.md
```

## Run locally
```bash
npm install
npm run dev            # http://localhost:3000
npm run verify         # lint + typecheck + unit tests + production build
```
To regenerate the data and the reference model (optional, needs Python 3.10+):
```bash
pip install -r scripts/requirements.txt
npm run data:generate
npm run model:reference
npm test               # confirms the browser model still matches scikit-learn
```

## CSV upload format
13 required columns: `participant_id, session_id, session_date (YYYY-MM-DD), exercise_type, duration_min, repetition_count, range_of_motion_deg, movement_completion_pct, consistency_score, movement_variability_pct, accuracy_score, fatigue_indicator, completion_status`. See [docs/DATA_DICTIONARY.md](docs/DATA_DICTIONARY.md) and the sample file [public/data/sample_sessions.csv](public/data/sample_sessions.csv). Files stay in the browser and are never transmitted.

## Deployment
The app is fully static (all routes prerendered). To deploy on Vercel:
```bash
npm i -g vercel
vercel link            # or import the GitHub repo in the Vercel dashboard
vercel deploy --prod
```
No environment variables are required.

## Limitations
- Synthetic, mostly linear data. Real movement data would be noisier, non-linear, and device-dependent.
- 24 participants means evaluation is indicative only. The deterministic split (sorted ID mod 4) is reproducible but not randomised.
- One target (next-session completion). Rule thresholds are demonstration heuristics, not clinical thresholds.
- Uploaded data live only in the open browser tab and are lost on reload.
- Not clinically validated. Any real-world use would require validated measurement, representative data, prospective evaluation, regulatory review, and clinician oversight.
