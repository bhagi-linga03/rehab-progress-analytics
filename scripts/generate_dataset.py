"""
Synthetic rehabilitation session dataset generator.

DEMONSTRATION DATA ONLY. Every participant, session and measurement produced by
this script is synthetic. Values do not represent real individuals, clinical
trials, or validated clinical outcomes. Ranges are chosen to be plausible for a
software demonstration; they are NOT clinical norms or thresholds.

Generation approach
-------------------
1. Each fictional participant is assigned one exercise programme (exercise type)
   and a hidden trajectory archetype (steady gain, plateau, gain-then-decline,
   fluctuating, gradual decline). The archetype is NOT written to the dataset -
   the analytics must discover patterns from the observable fields only.
2. A latent "movement ability" value a(t) in [0, 1] evolves session by session
   according to the archetype, plus Gaussian noise.
3. Observable fields are generated from a(t) and a simulated fatigue indicator
   with documented linear relationships + noise, then clipped to the documented
   measurement ranges (see EXERCISES / RANGES below and docs/DATA_DICTIONARY.md).
4. Session dates follow irregular 2-7 day intervals; some participants have a
   longer gap to simulate missed sessions.
5. A small, documented set of data-quality defects is injected so the data
   quality module has something real to detect (see INJECTED_ISSUES).

Usage:  python3 scripts/generate_dataset.py
Output: public/data/sample_sessions.csv
"""

from __future__ import annotations

import csv
import math
from datetime import date, timedelta
from pathlib import Path

import numpy as np

SEED = 20260105
N_PARTICIPANTS = 24
OUT_PATH = Path(__file__).resolve().parents[1] / "public" / "data" / "sample_sessions.csv"

# exercise type -> (documented ROM measurement range in degrees, target reps per session)
EXERCISES = {
    "Shoulder Flexion": ((0, 180), 20),
    "Elbow Flexion": ((0, 150), 24),
    "Wrist Extension": ((0, 90), 30),
    "Knee Flexion": ((0, 150), 20),
    "Hip Abduction": ((0, 60), 18),
}

ARCHETYPES = (
    ["steady_gain"] * 8
    + ["plateau"] * 5
    + ["gain_then_decline"] * 4
    + ["fluctuating"] * 4
    + ["gradual_decline"] * 3
)

COLUMNS = [
    "participant_id",
    "session_id",
    "session_date",
    "exercise_type",
    "duration_min",
    "repetition_count",
    "range_of_motion_deg",
    "movement_completion_pct",
    "consistency_score",
    "movement_variability_pct",
    "accuracy_score",
    "fatigue_indicator",
    "completion_status",
]


def clip(v: float, lo: float, hi: float) -> float:
    return float(min(hi, max(lo, v)))


def latent_trajectory(archetype: str, n: int, rng: np.random.Generator) -> np.ndarray:
    t = np.arange(n)
    if archetype == "steady_gain":
        a0 = rng.uniform(0.22, 0.42)
        k = rng.uniform(0.12, 0.25)
        a = a0 + (0.88 - a0) * (1 - np.exp(-k * t))
        noise = 0.025
    elif archetype == "plateau":
        a0 = rng.uniform(0.40, 0.58)
        a = a0 + 0.12 * (1 - np.exp(-0.5 * t))
        noise = 0.022
    elif archetype == "gain_then_decline":
        a0 = rng.uniform(0.30, 0.45)
        peak = int(round(n * rng.uniform(0.55, 0.65)))
        rise = a0 + (0.78 - a0) * np.minimum(t, peak) / max(peak, 1)
        decline = np.where(t > peak, (t - peak) * rng.uniform(0.045, 0.065), 0.0)
        a = rise - decline
        noise = 0.022
    elif archetype == "fluctuating":
        a0 = rng.uniform(0.40, 0.60)
        a = a0 + 0.008 * t
        noise = 0.07
    elif archetype == "gradual_decline":
        a0 = rng.uniform(0.58, 0.72)
        a = a0 - rng.uniform(0.018, 0.03) * t
        noise = 0.022
    else:  # pragma: no cover
        raise ValueError(archetype)
    return np.clip(a + rng.normal(0, noise, n), 0.02, 0.98)


def generate() -> list[dict]:
    rng = np.random.default_rng(SEED)
    exercise_names = list(EXERCISES)
    archetypes = list(ARCHETYPES)
    rng.shuffle(archetypes)

    rows: list[dict] = []
    for p in range(N_PARTICIPANTS):
        pid = f"RP-{p + 1:03d}"
        exercise = exercise_names[p % len(exercise_names)]
        (rom_lo, rom_hi), target_reps = EXERCISES[exercise]
        archetype = archetypes[p]
        n_sessions = int(rng.integers(8, 15))
        a = latent_trajectory(archetype, n_sessions, rng)

        start = date(2026, 1, 5) + timedelta(days=int(rng.integers(0, 35)))
        gap_at = int(rng.integers(3, n_sessions - 1)) if rng.random() < 0.3 else -1
        d = start
        for s in range(n_sessions):
            if s > 0:
                step = int(rng.choice([2, 3, 3, 4, 4, 5, 7]))
                if s == gap_at:
                    step = int(rng.integers(14, 22))  # simulated missed sessions
                d = d + timedelta(days=step)

            ability = float(a[s])
            fatigue = clip(round(3.0 + (1 - ability) * 3.5 + rng.normal(0, 1.1)), 0, 10)
            if archetype in ("gain_then_decline", "gradual_decline") and s >= n_sessions - 3:
                fatigue = clip(fatigue + 1, 0, 10)

            completion = clip(35 + 60 * ability - 1.0 * (fatigue - 3) + rng.normal(0, 3.5), 0, 100)
            consistency = clip(45 + 45 * ability - 2.0 * (fatigue - 3) + rng.normal(0, 4), 0, 100)
            variability = clip(4 + 0.35 * (100 - consistency) + rng.normal(0, 2), 0.5, 100)
            span = rom_hi - rom_lo
            rom = clip(rom_lo + span * (0.30 + 0.60 * ability) + rng.normal(0, 0.03 * span), rom_lo, rom_hi)
            accuracy = clip(0.6 * completion + 0.4 * consistency + rng.normal(0, 3), 0, 100)
            reps = max(0, int(round(target_reps * (0.55 + 0.5 * ability) + rng.normal(0, 1.5))))
            duration = clip(12 + reps * 0.45 + fatigue * 0.6 + rng.normal(0, 2), 5, 120)

            status = "Completed"
            if rng.random() < 0.03 + (0.12 if fatigue >= 8 else 0.0):
                status = "Discontinued"
                duration *= 0.5
                reps = int(reps * 0.5)
                completion *= 0.6
            elif completion < 55:
                status = "Partial"

            rows.append(
                {
                    "participant_id": pid,
                    "session_id": f"{pid}-S{s + 1:02d}",
                    "session_date": d.isoformat(),
                    "exercise_type": exercise,
                    "duration_min": round(duration, 1),
                    "repetition_count": reps,
                    "range_of_motion_deg": round(rom, 1),
                    "movement_completion_pct": round(completion, 1),
                    "consistency_score": round(consistency, 1),
                    "movement_variability_pct": round(variability, 1),
                    "accuracy_score": round(accuracy, 1),
                    "fatigue_indicator": int(fatigue),
                    "completion_status": status,
                }
            )
    return rows


# Documented, deliberately injected defects so the data-quality module can be demonstrated.
INJECTED_ISSUES = [
    ("missing value", "RP-004-S05", "consistency_score blanked"),
    ("missing value", "RP-011-S03", "range_of_motion_deg blanked"),
    ("duplicate session ID", "RP-009-S06", "row duplicated verbatim"),
    ("out-of-range value", "RP-015-S04", "movement_completion_pct set to 112.0"),
    ("inconsistent participant ID", "RP-007-S04", "participant_id written as 'rp-007'"),
    ("invalid date", "RP-020-S07", "session_date set to 2026-02-30"),
]


def inject_issues(rows: list[dict]) -> list[dict]:
    by_id = {r["session_id"]: r for r in rows}
    by_id["RP-004-S05"]["consistency_score"] = ""
    by_id["RP-011-S03"]["range_of_motion_deg"] = ""
    by_id["RP-015-S04"]["movement_completion_pct"] = 112.0
    by_id["RP-007-S04"]["participant_id"] = "rp-007"
    by_id["RP-020-S07"]["session_date"] = "2026-02-30"
    dup_index = next(i for i, r in enumerate(rows) if r["session_id"] == "RP-009-S06")
    rows.insert(dup_index + 1, dict(rows[dup_index]))
    return rows


def main() -> None:
    rows = inject_issues(generate())
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with OUT_PATH.open("w", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=COLUMNS)
        writer.writeheader()
        writer.writerows(rows)
    participants = {r["participant_id"].upper() for r in rows}
    print(f"Wrote {len(rows)} rows for {len(participants)} synthetic participants -> {OUT_PATH}")
    for kind, sid, note in INJECTED_ISSUES:
        print(f"  injected {kind:28s} {sid}: {note}")


if __name__ == "__main__":
    main()
