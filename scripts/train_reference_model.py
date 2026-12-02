"""
Reference implementation of the next-session prediction model in scikit-learn.

The web application trains the same model in the browser (src/lib/model.ts) so
it can be re-fitted on uploaded data without a server. This script:

  1. applies the same cleaning rules as src/lib/ingest.ts,
  2. builds the same leakage-free lagged features,
  3. evaluates SimpleImputer -> StandardScaler -> Ridge(alpha=1.0) with a
     participant-level hold-out split and 4-fold grouped cross-validation,
  4. writes src/data/reference_model.json, which the unit tests use to check
     that the TypeScript implementation reproduces scikit-learn's results.

Usage: python3 scripts/train_reference_model.py
"""

from __future__ import annotations

import json
import re
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.impute import SimpleImputer
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

ROOT = Path(__file__).resolve().parents[1]
CSV = ROOT / "public" / "data" / "sample_sessions.csv"
OUT = ROOT / "src" / "data" / "reference_model.json"

ALPHA = 1.0
N_FOLDS = 4
TEST_FOLD = N_FOLDS - 1
MIN_HISTORY = 3

ROM_RANGES = {
    "Shoulder Flexion": (0, 180),
    "Elbow Flexion": (0, 150),
    "Wrist Extension": (0, 90),
    "Knee Flexion": (0, 150),
    "Hip Abduction": (0, 60),
}
RANGES = {
    "duration_min": (1, 180),
    "repetition_count": (0, 500),
    "movement_completion_pct": (0, 100),
    "consistency_score": (0, 100),
    "movement_variability_pct": (0, 100),
    "accuracy_score": (0, 100),
    "fatigue_indicator": (0, 10),
}
NUMERIC = list(RANGES) + ["range_of_motion_deg"]
FEATURES = [
    "completion_last",
    "completion_mean3",
    "completion_slope5",
    "rom_pct_of_range",
    "consistency_last",
    "variability_last",
    "accuracy_last",
    "duration_last",
    "reps_last",
    "fatigue_last",
    "days_since_prev",
    "session_number",
]


def parse_date(v: str):
    if not isinstance(v, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", v.strip()):
        return None
    try:
        return date.fromisoformat(v.strip())
    except ValueError:
        return None


def clean(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    df["row_number"] = np.arange(1, len(df) + 1)
    for c in ["participant_id", "session_id", "session_date", "exercise_type"]:
        df[c] = df[c].astype("string").str.strip()
    df["participant_id"] = df["participant_id"].str.upper()
    df = df[df.participant_id.notna() & (df.participant_id != "") & df.session_id.notna() & (df.session_id != "")]
    df = df[~df.session_id.str.upper().duplicated(keep="first")]
    df["date"] = df.session_date.map(parse_date)
    df = df[df.date.notna()].copy()
    df["day"] = df.date.map(lambda d: (d - date(1970, 1, 1)).days)
    for c in NUMERIC:
        df[c] = pd.to_numeric(df[c], errors="coerce")
    for c, (lo, hi) in RANGES.items():
        df.loc[(df[c] < lo) | (df[c] > hi), c] = np.nan
    rom_lo = df.exercise_type.map(lambda e: ROM_RANGES.get(e, (0, 180))[0])
    rom_hi = df.exercise_type.map(lambda e: ROM_RANGES.get(e, (0, 180))[1])
    df.loc[(df.range_of_motion_deg < rom_lo) | (df.range_of_motion_deg > rom_hi), "range_of_motion_deg"] = np.nan
    return df.sort_values(["participant_id", "day", "row_number"]).reset_index(drop=True)


def build_examples(df: pd.DataFrame) -> pd.DataFrame:
    rows = []
    for pid, g in df.groupby("participant_id", sort=True):
        g = g.reset_index(drop=True)
        for t in range(MIN_HISTORY - 1, len(g) - 1):
            cur, nxt = g.loc[t], g.loc[t + 1]
            if pd.isna(nxt.movement_completion_pct):
                continue
            hist = g.loc[:t]
            comp3 = hist.movement_completion_pct.iloc[-3:].dropna()
            last5 = hist.movement_completion_pct.iloc[-5:].reset_index(drop=True).dropna()
            slope = np.polyfit(last5.index.to_numpy(float), last5.to_numpy(float), 1)[0] if len(last5) >= 2 else np.nan
            lo, hi = ROM_RANGES.get(cur.exercise_type, (0, 180))
            rows.append(
                {
                    "participant_id": pid,
                    "exercise_type": cur.exercise_type,
                    "completion_last": cur.movement_completion_pct,
                    "completion_mean3": comp3.mean() if len(comp3) else np.nan,
                    "completion_slope5": slope,
                    "rom_pct_of_range": (cur.range_of_motion_deg - lo) / (hi - lo) * 100,
                    "consistency_last": cur.consistency_score,
                    "variability_last": cur.movement_variability_pct,
                    "accuracy_last": cur.accuracy_score,
                    "duration_last": cur.duration_min,
                    "reps_last": cur.repetition_count,
                    "fatigue_last": cur.fatigue_indicator,
                    "days_since_prev": cur.day - g.loc[t - 1].day if t > 0 else np.nan,
                    "session_number": t + 2,
                    "target": nxt.movement_completion_pct,
                }
            )
    return pd.DataFrame(rows)


def design(ex: pd.DataFrame, categories: list[str]) -> np.ndarray:
    onehot = np.column_stack([(ex.exercise_type == c).astype(float) for c in categories[1:]])
    return np.column_stack([ex[FEATURES].to_numpy(float), onehot])


def model():
    return make_pipeline(SimpleImputer(strategy="mean"), StandardScaler(), Ridge(alpha=ALPHA))


def scores(y, p):
    return {"n": int(len(y)), "mae": float(mean_absolute_error(y, p)), "rmse": float(np.sqrt(mean_squared_error(y, p))), "r2": float(r2_score(y, p))}


def main() -> None:
    df = clean(pd.read_csv(CSV, dtype=str, keep_default_na=False, na_values=[""]))
    ex = build_examples(df)
    participants = sorted(df.participant_id.unique())
    categories = sorted(df.exercise_type.unique())
    fold_of = {p: i % N_FOLDS for i, p in enumerate(participants)}
    folds = ex.participant_id.map(fold_of).to_numpy()
    X, y = design(ex, categories), ex.target.to_numpy(float)

    tr, te = folds != TEST_FOLD, folds == TEST_FOLD
    m = model().fit(X[tr], y[tr])
    pred = m.predict(X[te])
    test = scores(y[te], pred)
    persistence = scores(y[te], ex.completion_last.to_numpy(float)[te])

    cv = []
    for k in range(N_FOLDS):
        mk = model().fit(X[folds != k], y[folds != k])
        cv.append(float(mean_absolute_error(y[folds == k], mk.predict(X[folds == k]))))

    final = model().fit(X, y)
    report = {
        "generated_by": "scripts/train_reference_model.py (scikit-learn)",
        "n_examples": int(len(ex)),
        "n_train": int(tr.sum()),
        "n_test": int(te.sum()),
        "test_participants": sorted(ex.participant_id[te].unique().tolist()),
        "test": test,
        "train": scores(y[tr], m.predict(X[tr])),
        "baseline_persistence": persistence,
        "cv_fold_mae": cv,
        "final_coefficients_standardised": final[-1].coef_.tolist(),
        "final_intercept": float(final[-1].intercept_),
        "features": FEATURES + [f"exercise={c}" for c in categories[1:]],
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(report, indent=2))
    print(json.dumps({k: report[k] for k in ["n_examples", "n_train", "n_test", "test", "baseline_persistence", "cv_fold_mae"]}, indent=2))


if __name__ == "__main__":
    main()
