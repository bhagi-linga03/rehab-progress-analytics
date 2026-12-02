# Technical methodology

> Independent technical demonstration. All data are synthetic. Nothing here is a diagnostic or treatment tool, and nothing has been clinically validated.

## 1. Synthetic dataset
`scripts/generate_dataset.py` (NumPy, seed `20260105`) creates 24 fictional participants (`RP-001`…`RP-024`), 8–14 sessions each, across five exercise programmes.

- Each participant gets a hidden trajectory archetype: steady gain (8), plateau (5), gain-then-decline (4), fluctuating (4), gradual decline (3). The archetype is **not** written to the CSV.
- A latent ability `a(t) ∈ [0,1]` evolves per session with Gaussian noise. Observable fields are linear functions of `a(t)` and a simulated fatigue rating, plus noise, clipped to documented ranges:
  - completion ≈ 35 + 60·a − (fatigue − 3) + ε(σ=3.5)
  - consistency ≈ 45 + 45·a − 2·(fatigue − 3) + ε(σ=4)
  - variability ≈ 4 + 0.35·(100 − consistency) + ε(σ=2)
  - ROM ≈ lo + span·(0.30 + 0.60·a) + ε(3% of span)
  - accuracy ≈ 0.6·completion + 0.4·consistency + ε(σ=3)
  - reps, duration and completion status derived consistently (e.g. *Discontinued* sessions have halved duration and reps).
- Intervals are 2–7 days, and ~30% of participants have one 14–21 day gap.
- Six defects are injected on purpose: two missing values, one duplicated row, one out-of-range completion (112.0), one lower-case participant ID, one impossible date (2026-02-30).

Result: 250 rows, of which 248 are analysed after cleaning.

## 2. Ingestion, data quality and cleaning (`src/lib/ingest.ts`)
1. **Structure:** `.csv` extension or MIME type, ≤5 MB, ≤20,000 rows, all 13 required columns, no duplicate headers, at least one data row.
2. **Record checks:** missing values, duplicate session IDs (exact vs conflicting), strict ISO dates that must exist on the calendar, non-numeric values, values outside documented ranges (ROM depends on exercise), invalid completion status, participant-ID inconsistencies (case/whitespace, format differing from ≥80% of IDs, session ID not prefixed by participant ID when ≥90% are), undocumented exercise types, and large changes between consecutive sessions (completion or consistency ±25 points, ROM ±30% of range).
3. **Handling:** rows missing participant ID, session ID or a valid date, and duplicate session IDs, are excluded. Invalid or out-of-range values become missing. IDs are normalised to trimmed upper case. Large changes are only flagged.
4. **Score:** 100 × (0.3·completeness + 0.3·validity + 0.2·uniqueness + 0.2·consistency). Each component's numerator and denominator is shown in the UI.

## 3. Descriptive & longitudinal analytics (`src/lib/analytics.ts`)
- Means skip missing values.
- **Trend:** OLS slope of a metric vs session number, 95% CI = slope ± t(0.975, n−2)·SE. A direction is reported only when the CI excludes 0 and n ≥ 4. Labels describe numbers, not clinical status.
- **Own-history comparison:** first-3 vs last-3 session means.

## 4. Predictive model (`src/lib/model.ts`, reference `scripts/train_reference_model.py`)
- **Target:** movement completion of the next session (t+1).
- **Features:** 12 lagged numeric features from sessions 1…t plus one-hot exercise type (see the data dictionary). Examples start at the 3rd session.
- **Algorithm:** mean imputation → standardisation → ridge regression (α = 1), solved in closed form in TypeScript. This equals scikit-learn's `SimpleImputer → StandardScaler → Ridge`; `tests/pipeline.test.ts` asserts agreement with `src/data/reference_model.json` to 1e-6.
- **Leakage controls:**
  - Features use only past sessions.
  - Imputation and scaling are fitted on training rows only.
  - Participants are split into 4 folds (sorted ID index mod 4). Fold 4 is the hold-out set, so test participants are never seen in training.
- **Evaluation:** MAE, RMSE and R² on hold-out participants, compared with naive baselines ("next = current", "next = mean of last 3"). 4-fold grouped cross-validation reports fold-to-fold MAE variation and gives out-of-fold predictions for every example.
- **Uncertainty:** 80% empirical interval = forecast + [P10, P90] of out-of-fold residuals.
- **Importance:** standardised coefficients (final model) and seeded permutation importance (10 repeats) on hold-out participants.

### Results on the synthetic sample

| Method (hold-out, 6 participants, 46 predictions) | MAE | RMSE | R² |
|---|---|---|---|
| Ridge regression | 6.51 | 8.94 | 0.135 |
| Baseline: next = current session | 7.40 | 10.35 | −0.158 |
| Baseline: next = mean of last 3 | 6.73 | 9.09 | 0.106 |

Grouped CV MAE by fold: 5.40, 6.56, 4.74, 6.51 (mean 5.80 ± 0.89).

The model beats both naive baselines, but only modestly. The low R² is expected because the generator adds session-level noise that cannot be predicted. With only 6 hold-out participants these figures are indicative, and the application says so. When uploaded data are too small (fewer than 4 participants with ≥4 sessions, or fewer than 20 examples), no metrics are shown.

## 5. Rule-based trend monitoring (`src/lib/monitoring.ts`)
Each rule compares a participant only with their own history. The defaults below are adjustable in the UI:

| Rule | Condition | Level |
|---|---|---|
| Consecutive completion decreases | Last 3 changes all negative, total ≥5 points | Requires review |
| Consistency decrease | Mean of last 3 vs earlier mean drops by ≥ max(5, 1 SD of earlier) | Requires review |
| Variability increase | Increase ≥ max(2, 1 SD of earlier) | Requires review |
| ROM change | \|Δ\| ≥ max(5% of earlier mean, 1 SD); decrease = review, increase = informational | Review / Observation |
| Missing / delayed sessions | Gap ≥14 days and ≥2× median interval, or no session in final 14 days of selection | Observation |
| Unusual vs own history | Latest value \|z\| ≥ 2.5 vs earlier sessions (≥4) | Requires review |

Every observation carries the triggering numbers and a "why flagged" explanation. Wording is limited to phrases such as "Performance trend requires review" and "Additional observation may be useful".

## 6. What this cannot establish
Recovery likelihood, diagnosis, clinical status, treatment choice, causal effects, or performance on real people or devices.

## 7. What real-world use would require
Validated sensors and definitions, ethically collected representative data, prospective evaluation against clinically meaningful outcomes, subgroup/fairness analysis, calibration and drift monitoring, privacy/security controls, regulatory review, and interpretation by qualified clinicians.
