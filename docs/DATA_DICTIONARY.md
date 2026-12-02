# Data dictionary

> All records in the sample dataset are **synthetic**. They do not represent real individuals, clinical trials, or validated clinical outcomes.
> Ranges below are *measurement-validity ranges* used by the data-quality checks in this demo. They are **not** clinical norms or thresholds.

## Session record (one row per session) — `public/data/sample_sessions.csv`

All 13 columns are required in uploaded CSV files (header names are case-insensitive; spaces/hyphens are converted to underscores; extra columns are ignored).

| Column | Label | Type | Valid range | Origin | Definition |
|---|---|---|---|---|---|
| `participant_id` | Participant ID | identifier | — | Identifier | Fictional participant identifier (e.g. RP-001). Normalised to trimmed upper case for analysis. |
| `session_id` | Session ID | identifier | — | Identifier | Unique session identifier. Duplicates are flagged and only the first occurrence is analysed. |
| `session_date` | Session date | date | YYYY-MM-DD | Recorded session metadata | Calendar date of the session in ISO format YYYY-MM-DD. |
| `exercise_type` | Exercise type | category | — | Recorded session metadata | Rehabilitation exercise performed. Each sample participant follows one exercise programme. |
| `duration_min` | Session duration | number | 1–180 min | Recorded session metadata | Active session time in minutes. |
| `repetition_count` | Repetition count | integer | 0–500 reps | Simulated measurement | Number of repetitions recorded during the session. |
| `range_of_motion_deg` | Range of motion | number | 0–180 ° | Simulated measurement | Peak joint angle reached (degrees). Validity range depends on exercise type (e.g. Wrist Extension 0–90°, Hip Abduction 0–60°). |
| `movement_completion_pct` | Movement completion | number | 0–100 % | Simulated measurement | Share of the prescribed movement trajectory completed, averaged over repetitions. |
| `consistency_score` | Consistency score | number | 0–100 0–100 | Simulated measurement | Repetition-to-repetition similarity of the movement pattern (higher = more similar). |
| `movement_variability_pct` | Movement variability | number | 0–100 % CV | Simulated measurement | Coefficient of variation of peak angle across repetitions (higher = more variable). |
| `accuracy_score` | Exercise accuracy | number | 0–100 0–100 | Simulated measurement | Agreement between the performed and the reference movement path. |
| `fatigue_indicator` | Fatigue indicator | integer | 0–10 0–10 | Simulated self-report | Self-reported fatigue rating at session end (0 = none, 10 = maximal). |
| `completion_status` | Completion status | category | Completed \| Partial \| Discontinued | Recorded session metadata | Completed, Partial, or Discontinued. |

### Range of motion validity range by exercise type

| Exercise type | Range (°) |
|---|---|
| Shoulder Flexion | 0–180 |
| Elbow Flexion | 0–150 |
| Wrist Extension | 0–90 |
| Knee Flexion | 0–150 |
| Hip Abduction | 0–60 |
| Any other type | 0–180 (flagged as *undocumented exercise type*, info) |

## Calculated analytical features

| Name | Where shown | Calculation |
|---|---|---|
| Average completion / duration / consistency | Dashboard | Arithmetic mean over filtered sessions with a valid value |
| Completion slope (pts/session) | Participants, Analysis | OLS slope of completion vs session number (1, 2, …) |
| 95% CI of slope | Participants, Analysis | slope ± t(0.975, n−2) × SE(slope) |
| Progress trend | Participants, Dashboard | *Upward* / *Downward* if the 95% CI excludes 0 (≥4 sessions); otherwise *No clear trend* or *Insufficient data* |
| First 3 vs last 3 | Analysis | Mean of earliest three vs most recent three sessions of the same participant |
| Weekly averages | Dashboard | Means per Monday-starting calendar week |
| Data-quality score | Data Quality | 100 × (0.3·completeness + 0.3·validity + 0.2·uniqueness + 0.2·consistency) |

## Model features (predict session t+1 from sessions 1…t)

| Feature | Definition |
|---|---|
| `completion_last` | Completion of session t |
| `completion_mean3` | Mean completion of sessions t−2…t (non-missing) |
| `completion_slope5` | OLS slope of completion over the last ≤5 sessions |
| `rom_pct_of_range` | ROM of session t as % of the exercise's documented range |
| `consistency_last`, `variability_last`, `accuracy_last`, `duration_last`, `reps_last`, `fatigue_last` | Values from session t |
| `days_since_prev` | Days between sessions t−1 and t |
| `session_number` | Index of the target session (t+1) |
| `exercise=<type>` | One-hot exercise type (alphabetical, first category dropped) |

**Target:** `movement_completion_pct` of session t+1.

## Data categories used in the interface

| Tag | Meaning |
|---|---|
| Simulated measurement | Values in session records (synthetic in the sample) |
| Calculated | Derived by a documented calculation |
| Model prediction | Output of the ridge model — an estimate, not an observation |
| User-entered | Uploaded files and settings chosen by the user (filters, rule thresholds) |
