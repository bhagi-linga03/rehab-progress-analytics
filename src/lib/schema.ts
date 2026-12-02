/**
 * Single source of truth for the session data schema. Used by the CSV
 * validator, the data-quality module, and the data dictionary UI.
 *
 * The documented ranges are *measurement validity ranges* for this demo
 * (values outside them are treated as data-entry or sensor errors). They are
 * not clinical norms, targets or thresholds.
 */

export type FieldKind = "identifier" | "date" | "category" | "number" | "integer";
export type FieldOrigin = "Identifier" | "Simulated measurement" | "Simulated self-report" | "Recorded session metadata";

export interface FieldSpec {
  key: SessionColumn;
  label: string;
  kind: FieldKind;
  unit?: string;
  min?: number;
  max?: number;
  origin: FieldOrigin;
  description: string;
}

export const SESSION_COLUMNS = [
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
] as const;

export type SessionColumn = (typeof SESSION_COLUMNS)[number];

export const COMPLETION_STATUSES = ["Completed", "Partial", "Discontinued"] as const;

/** Documented range-of-motion measurement range per exercise type (degrees). */
export const EXERCISE_ROM_RANGES: Record<string, [number, number]> = {
  "Shoulder Flexion": [0, 180],
  "Elbow Flexion": [0, 150],
  "Wrist Extension": [0, 90],
  "Knee Flexion": [0, 150],
  "Hip Abduction": [0, 60],
};
/** Used for exercise types not in the table above (e.g. in uploaded files). */
export const DEFAULT_ROM_RANGE: [number, number] = [0, 180];

export function romRangeFor(exercise: string): [number, number] {
  return EXERCISE_ROM_RANGES[exercise] ?? DEFAULT_ROM_RANGE;
}

export const FIELD_SPECS: FieldSpec[] = [
  {
    key: "participant_id",
    label: "Participant ID",
    kind: "identifier",
    origin: "Identifier",
    description: "Fictional participant identifier (e.g. RP-001). Normalised to trimmed upper case for analysis.",
  },
  {
    key: "session_id",
    label: "Session ID",
    kind: "identifier",
    origin: "Identifier",
    description: "Unique session identifier. Duplicates are flagged and only the first occurrence is analysed.",
  },
  {
    key: "session_date",
    label: "Session date",
    kind: "date",
    origin: "Recorded session metadata",
    description: "Calendar date of the session in ISO format YYYY-MM-DD.",
  },
  {
    key: "exercise_type",
    label: "Exercise type",
    kind: "category",
    origin: "Recorded session metadata",
    description: "Rehabilitation exercise performed. Each sample participant follows one exercise programme.",
  },
  {
    key: "duration_min",
    label: "Session duration",
    kind: "number",
    unit: "min",
    min: 1,
    max: 180,
    origin: "Recorded session metadata",
    description: "Active session time in minutes.",
  },
  {
    key: "repetition_count",
    label: "Repetition count",
    kind: "integer",
    unit: "reps",
    min: 0,
    max: 500,
    origin: "Simulated measurement",
    description: "Number of repetitions recorded during the session.",
  },
  {
    key: "range_of_motion_deg",
    label: "Range of motion",
    kind: "number",
    unit: "°",
    min: 0,
    max: 180,
    origin: "Simulated measurement",
    description:
      "Peak joint angle reached (degrees). Validity range depends on exercise type (e.g. Wrist Extension 0–90°, Hip Abduction 0–60°).",
  },
  {
    key: "movement_completion_pct",
    label: "Movement completion",
    kind: "number",
    unit: "%",
    min: 0,
    max: 100,
    origin: "Simulated measurement",
    description: "Share of the prescribed movement trajectory completed, averaged over repetitions.",
  },
  {
    key: "consistency_score",
    label: "Consistency score",
    kind: "number",
    unit: "0–100",
    min: 0,
    max: 100,
    origin: "Simulated measurement",
    description: "Repetition-to-repetition similarity of the movement pattern (higher = more similar).",
  },
  {
    key: "movement_variability_pct",
    label: "Movement variability",
    kind: "number",
    unit: "% CV",
    min: 0,
    max: 100,
    origin: "Simulated measurement",
    description: "Coefficient of variation of peak angle across repetitions (higher = more variable).",
  },
  {
    key: "accuracy_score",
    label: "Exercise accuracy",
    kind: "number",
    unit: "0–100",
    min: 0,
    max: 100,
    origin: "Simulated measurement",
    description: "Agreement between the performed and the reference movement path.",
  },
  {
    key: "fatigue_indicator",
    label: "Fatigue indicator",
    kind: "integer",
    unit: "0–10",
    min: 0,
    max: 10,
    origin: "Simulated self-report",
    description: "Self-reported fatigue rating at session end (0 = none, 10 = maximal).",
  },
  {
    key: "completion_status",
    label: "Completion status",
    kind: "category",
    origin: "Recorded session metadata",
    description: "Completed, Partial, or Discontinued.",
  },
];

export const FIELD_BY_KEY: Record<SessionColumn, FieldSpec> = Object.fromEntries(
  FIELD_SPECS.map((f) => [f.key, f]),
) as Record<SessionColumn, FieldSpec>;

/** Analysis-ready session record (after cleaning). Numeric nulls = missing or invalid. */
export interface Session {
  rowNumber: number; // 1-based data row in the source file (header excluded)
  participantId: string;
  sessionId: string;
  date: string; // YYYY-MM-DD
  day: number; // days since 1970-01-01 (UTC)
  exerciseType: string;
  durationMin: number | null;
  reps: number | null;
  rom: number | null;
  completion: number | null;
  consistency: number | null;
  variability: number | null;
  accuracy: number | null;
  fatigue: number | null;
  status: string | null;
}

export type NumericKey = "durationMin" | "reps" | "rom" | "completion" | "consistency" | "variability" | "accuracy" | "fatigue";

export const NUMERIC_COLUMN_TO_KEY: Partial<Record<SessionColumn, NumericKey>> = {
  duration_min: "durationMin",
  repetition_count: "reps",
  range_of_motion_deg: "rom",
  movement_completion_pct: "completion",
  consistency_score: "consistency",
  movement_variability_pct: "variability",
  accuracy_score: "accuracy",
  fatigue_indicator: "fatigue",
};

export const METRIC_LABELS: Record<NumericKey, string> = {
  durationMin: "Session duration (min)",
  reps: "Repetitions",
  rom: "Range of motion (°)",
  completion: "Movement completion (%)",
  consistency: "Consistency score",
  variability: "Movement variability (% CV)",
  accuracy: "Exercise accuracy",
  fatigue: "Fatigue indicator (0–10)",
};
