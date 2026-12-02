/**
 * CSV ingestion pipeline: parse -> structural validation -> record-level data
 * quality checks -> cleaned, analysis-ready sessions.
 *
 * Runs entirely in the browser. Uploaded files are never sent anywhere.
 */
import Papa from "papaparse";
import {
  COMPLETION_STATUSES,
  EXERCISE_ROM_RANGES,
  FIELD_BY_KEY,
  NUMERIC_COLUMN_TO_KEY,
  SESSION_COLUMNS,
  type Session,
  type SessionColumn,
  romRangeFor,
} from "./schema";

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_ROWS = 20000;

export type RawRow = Record<string, string>;

export type IssueType =
  | "missing_value"
  | "duplicate_session_id"
  | "invalid_date"
  | "invalid_value"
  | "out_of_range"
  | "inconsistent_participant_id"
  | "large_change"
  | "unknown_exercise_type";

export type Severity = "error" | "warning" | "info";

export interface QualityIssue {
  id: number;
  type: IssueType;
  severity: Severity;
  rowNumber: number;
  sessionId: string;
  participantId: string;
  field?: SessionColumn;
  value?: string;
  message: string;
  handling: string;
}

export const ISSUE_TYPE_LABELS: Record<IssueType, string> = {
  missing_value: "Missing value",
  duplicate_session_id: "Duplicate session ID",
  invalid_date: "Invalid date",
  invalid_value: "Invalid value",
  out_of_range: "Outside documented range",
  inconsistent_participant_id: "Inconsistent participant ID",
  large_change: "Large change between sessions",
  unknown_exercise_type: "Undocumented exercise type",
};

/** Thresholds used for the "large change between consecutive sessions" check. */
export const LARGE_CHANGE_RULES = {
  completionPoints: 25,
  consistencyPoints: 25,
  romShareOfRange: 0.3,
};

export interface QualityScore {
  completeness: number;
  validity: number;
  uniqueness: number;
  consistency: number;
  overall: number;
  counts: {
    rows: number;
    cells: number;
    missingCells: number;
    checkedCells: number;
    invalidCells: number;
    duplicateRows: number;
    inconsistentRows: number;
  };
}

export const QUALITY_WEIGHTS = { completeness: 0.3, validity: 0.3, uniqueness: 0.2, consistency: 0.2 };

export interface StructureResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  headers: string[];
  rows: RawRow[];
}

export interface Dataset {
  name: string;
  source: "sample" | "upload";
  loadedAt: string;
  headers: string[];
  rawRows: RawRow[];
  sessions: Session[];
  issues: QualityIssue[];
  excludedRows: number[];
  score: QualityScore;
  structureWarnings: string[];
}

function normaliseHeader(h: string): string {
  return h
    .replace(/^﻿/, "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

/** Parse CSV text and check that it is structurally usable. */
export function parseCsv(text: string): StructureResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!text.trim()) {
    return { ok: false, errors: ["The file is empty."], warnings, headers: [], rows: [] };
  }
  const parsed = Papa.parse<RawRow>(text, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: normaliseHeader,
  });
  const headers = (parsed.meta.fields ?? []).filter((h) => h.length > 0);

  const missing = SESSION_COLUMNS.filter((c) => !headers.includes(c));
  if (missing.length > 0) {
    errors.push(`Missing required column${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}.`);
  }
  const extra = headers.filter((h) => !(SESSION_COLUMNS as readonly string[]).includes(h));
  if (extra.length > 0) warnings.push(`Ignored unrecognised column${extra.length > 1 ? "s" : ""}: ${extra.join(", ")}.`);

  const dupHeaders = headers.filter((h, i) => headers.indexOf(h) !== i);
  if (dupHeaders.length > 0) errors.push(`Duplicate column header(s): ${[...new Set(dupHeaders)].join(", ")}.`);

  const fieldMismatch = parsed.errors.filter((e) => e.type === "FieldMismatch");
  const otherErrors = parsed.errors.filter((e) => e.type !== "FieldMismatch");
  if (fieldMismatch.length > 0) {
    const sample = fieldMismatch
      .slice(0, 3)
      .map((e) => `row ${(e.row ?? 0) + 1}`)
      .join(", ");
    warnings.push(
      `${fieldMismatch.length} row(s) have a different number of fields than the header (e.g. ${sample}); missing fields are treated as empty.`,
    );
  }
  for (const e of otherErrors.slice(0, 3)) errors.push(`CSV parsing error near row ${(e.row ?? 0) + 1}: ${e.message}.`);

  const rows = parsed.data;
  if (rows.length === 0) errors.push("The file contains a header but no data rows.");
  if (rows.length > MAX_ROWS) errors.push(`The file has ${rows.length} rows; this browser demo accepts up to ${MAX_ROWS}.`);

  return { ok: errors.length === 0, errors, warnings, headers, rows };
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Returns days since epoch for a strict, real YYYY-MM-DD date, else null. */
export function parseIsoDate(value: string): number | null {
  const m = ISO_DATE.exec(value.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const ms = Date.UTC(y, mo - 1, d);
  const dt = new Date(ms);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return Math.round(ms / 86400000);
}

export function dayToIso(day: number): string {
  return new Date(day * 86400000).toISOString().slice(0, 10);
}

function idShape(id: string): string {
  return id.replace(/[A-Za-z]/g, "A").replace(/[0-9]/g, "9");
}

/** Record-level data quality assessment and cleaning. */
export function assessAndClean(rows: RawRow[]): {
  sessions: Session[];
  issues: QualityIssue[];
  excludedRows: number[];
  score: QualityScore;
} {
  const issues: QualityIssue[] = [];
  let nextId = 1;
  const add = (i: Omit<QualityIssue, "id">) => issues.push({ id: nextId++, ...i });

  let missingCells = 0;
  let invalidCells = 0;
  let checkedCells = 0;
  let duplicateRows = 0;
  const inconsistentRowSet = new Set<number>();
  const excluded = new Set<number>();

  // Dominant participant-ID shape (e.g. "AA-999"), used to spot inconsistent identifiers.
  const shapeCounts = new Map<string, number>();
  for (const r of rows) {
    const id = (r.participant_id ?? "").trim().toUpperCase();
    if (id) shapeCounts.set(idShape(id), (shapeCounts.get(idShape(id)) ?? 0) + 1);
  }
  let dominantShape: string | null = null;
  const totalIds = [...shapeCounts.values()].reduce((a, b) => a + b, 0);
  for (const [shape, c] of shapeCounts) if (c / totalIds >= 0.8) dominantShape = shape;

  // Do session IDs conventionally start with their participant ID?
  let prefixed = 0;
  for (const r of rows) {
    const pid = (r.participant_id ?? "").trim().toUpperCase();
    const sid = (r.session_id ?? "").trim().toUpperCase();
    if (pid && sid.startsWith(pid)) prefixed++;
  }
  const sessionPrefixConvention = rows.length > 0 && prefixed / rows.length >= 0.9;

  const seenSessions = new Map<string, { rowNumber: number; raw: RawRow }>();
  const sessions: Session[] = [];

  rows.forEach((raw, idx) => {
    const rowNumber = idx + 1;
    const rawPid = raw.participant_id ?? "";
    const participantId = rawPid.trim().toUpperCase();
    const sessionId = (raw.session_id ?? "").trim();
    const ctx = { rowNumber, sessionId: sessionId || `(row ${rowNumber})`, participantId: participantId || "(missing)" };

    // Missing values (every documented column is expected).
    for (const col of SESSION_COLUMNS) {
      const v = raw[col];
      if (v === undefined || v.trim() === "") {
        missingCells++;
        const critical = col === "participant_id" || col === "session_id" || col === "session_date";
        add({
          ...ctx,
          type: "missing_value",
          severity: critical ? "error" : "warning",
          field: col,
          message: `${FIELD_BY_KEY[col].label} is empty.`,
          handling: critical ? "Record excluded from analysis." : "Value treated as missing; other fields of the record are still used.",
        });
        if (critical) excluded.add(rowNumber);
      }
    }

    // Duplicate session IDs.
    if (sessionId) {
      const prev = seenSessions.get(sessionId.toUpperCase());
      if (prev) {
        duplicateRows++;
        const identical = SESSION_COLUMNS.every((c) => (prev.raw[c] ?? "").trim() === (raw[c] ?? "").trim());
        add({
          ...ctx,
          type: "duplicate_session_id",
          severity: "error",
          field: "session_id",
          value: sessionId,
          message: identical
            ? `Exact duplicate of row ${prev.rowNumber}.`
            : `Session ID already used in row ${prev.rowNumber} with different values.`,
          handling: `Excluded; first occurrence (row ${prev.rowNumber}) is kept.`,
        });
        excluded.add(rowNumber);
      } else {
        seenSessions.set(sessionId.toUpperCase(), { rowNumber, raw });
      }
    }

    // Participant identifier consistency.
    if (rawPid.trim() !== "") {
      checkedCells++;
      if (rawPid !== participantId) {
        inconsistentRowSet.add(rowNumber);
        add({
          ...ctx,
          type: "inconsistent_participant_id",
          severity: "warning",
          field: "participant_id",
          value: rawPid,
          message: `Identifier "${rawPid}" differs in case or whitespace from the normalised form "${participantId}".`,
          handling: `Normalised to "${participantId}".`,
        });
      } else if (dominantShape && idShape(participantId) !== dominantShape) {
        inconsistentRowSet.add(rowNumber);
        add({
          ...ctx,
          type: "inconsistent_participant_id",
          severity: "warning",
          field: "participant_id",
          value: rawPid,
          message: `Identifier format differs from the format used by ≥80% of records (${dominantShape}).`,
          handling: "Retained as a separate participant; verify the identifier.",
        });
      } else if (sessionPrefixConvention && sessionId && !sessionId.toUpperCase().startsWith(participantId)) {
        inconsistentRowSet.add(rowNumber);
        add({
          ...ctx,
          type: "inconsistent_participant_id",
          severity: "warning",
          field: "participant_id",
          value: rawPid,
          message: `Session ID "${sessionId}" does not start with the participant ID, unlike ≥90% of records.`,
          handling: "Retained; verify the participant–session link.",
        });
      }
    }

    // Dates.
    const rawDate = (raw.session_date ?? "").trim();
    let day: number | null = null;
    if (rawDate) {
      checkedCells++;
      day = parseIsoDate(rawDate);
      if (day === null) {
        invalidCells++;
        add({
          ...ctx,
          type: "invalid_date",
          severity: "error",
          field: "session_date",
          value: rawDate,
          message: ISO_DATE.test(rawDate)
            ? `"${rawDate}" is not a real calendar date.`
            : `"${rawDate}" is not in the required YYYY-MM-DD format.`,
          handling: "Record excluded from analysis (cannot be placed in time).",
        });
        excluded.add(rowNumber);
      }
    }

    const exerciseType = (raw.exercise_type ?? "").trim();
    if (exerciseType && !(exerciseType in EXERCISE_ROM_RANGES)) {
      add({
        ...ctx,
        type: "unknown_exercise_type",
        severity: "info",
        field: "exercise_type",
        value: exerciseType,
        message: `Exercise type "${exerciseType}" has no documented range-of-motion range.`,
        handling: "Generic 0–180° range used for validation.",
      });
    }

    // Numeric fields: parse and range-check.
    const numeric: Partial<Record<string, number | null>> = {};
    for (const [col, key] of Object.entries(NUMERIC_COLUMN_TO_KEY) as [SessionColumn, string][]) {
      const v = (raw[col] ?? "").trim();
      if (v === "") {
        numeric[key] = null;
        continue;
      }
      checkedCells++;
      const n = Number(v);
      if (!Number.isFinite(n)) {
        invalidCells++;
        numeric[key] = null;
        add({
          ...ctx,
          type: "invalid_value",
          severity: "error",
          field: col,
          value: v,
          message: `${FIELD_BY_KEY[col].label} "${v}" is not a number.`,
          handling: "Value treated as missing.",
        });
        continue;
      }
      const spec = FIELD_BY_KEY[col];
      const [lo, hi] = col === "range_of_motion_deg" ? romRangeFor(exerciseType) : [spec.min!, spec.max!];
      if (n < lo || n > hi) {
        invalidCells++;
        numeric[key] = null;
        add({
          ...ctx,
          type: "out_of_range",
          severity: "error",
          field: col,
          value: v,
          message: `${spec.label} ${v} is outside the documented measurement range ${lo}–${hi}${spec.unit && spec.unit.length <= 2 ? spec.unit : ""}.`,
          handling: "Value treated as missing (excluded from metrics and model).",
        });
        continue;
      }
      numeric[key] = n;
    }

    const rawStatus = (raw.completion_status ?? "").trim();
    let status: string | null = null;
    if (rawStatus) {
      checkedCells++;
      const match = COMPLETION_STATUSES.find((s) => s.toLowerCase() === rawStatus.toLowerCase());
      if (match) status = match;
      else {
        invalidCells++;
        add({
          ...ctx,
          type: "invalid_value",
          severity: "warning",
          field: "completion_status",
          value: rawStatus,
          message: `Completion status "${rawStatus}" is not one of ${COMPLETION_STATUSES.join(", ")}.`,
          handling: "Status treated as missing.",
        });
      }
    }

    if (excluded.has(rowNumber) || day === null) return;
    sessions.push({
      rowNumber,
      participantId,
      sessionId,
      date: rawDate,
      day,
      exerciseType: exerciseType || "Unspecified",
      durationMin: numeric.durationMin ?? null,
      reps: numeric.reps ?? null,
      rom: numeric.rom ?? null,
      completion: numeric.completion ?? null,
      consistency: numeric.consistency ?? null,
      variability: numeric.variability ?? null,
      accuracy: numeric.accuracy ?? null,
      fatigue: numeric.fatigue ?? null,
      status,
    });
  });

  sessions.sort((a, b) => (a.participantId < b.participantId ? -1 : a.participantId > b.participantId ? 1 : a.day - b.day || a.rowNumber - b.rowNumber));

  // Large changes between consecutive sessions of the same participant.
  for (let i = 1; i < sessions.length; i++) {
    const prev = sessions[i - 1];
    const cur = sessions[i];
    if (prev.participantId !== cur.participantId) continue;
    const ctx = { rowNumber: cur.rowNumber, sessionId: cur.sessionId, participantId: cur.participantId };
    const checks: [SessionColumn, number | null, number | null, number][] = [
      ["movement_completion_pct", prev.completion, cur.completion, LARGE_CHANGE_RULES.completionPoints],
      ["consistency_score", prev.consistency, cur.consistency, LARGE_CHANGE_RULES.consistencyPoints],
      [
        "range_of_motion_deg",
        prev.rom,
        cur.rom,
        (romRangeFor(cur.exerciseType)[1] - romRangeFor(cur.exerciseType)[0]) * LARGE_CHANGE_RULES.romShareOfRange,
      ],
    ];
    for (const [col, a, b, limit] of checks) {
      if (a === null || b === null) continue;
      const delta = b - a;
      if (Math.abs(delta) > limit) {
        inconsistentRowSet.add(cur.rowNumber);
        add({
          ...ctx,
          type: "large_change",
          severity: "warning",
          field: col,
          value: `${a} → ${b}`,
          message: `${FIELD_BY_KEY[col].label} changed by ${delta > 0 ? "+" : ""}${delta.toFixed(1)} since the previous session (${prev.sessionId}); limit ±${limit.toFixed(1)}.`,
          handling: "Retained; worth verifying against the source recording.",
        });
      }
    }
  }

  const n = rows.length;
  const cells = n * SESSION_COLUMNS.length;
  const completeness = cells > 0 ? 1 - missingCells / cells : 1;
  const validity = checkedCells > 0 ? 1 - invalidCells / checkedCells : 1;
  const uniqueness = n > 0 ? 1 - duplicateRows / n : 1;
  const consistency = n > 0 ? 1 - inconsistentRowSet.size / n : 1;
  const overall =
    100 *
    (QUALITY_WEIGHTS.completeness * completeness +
      QUALITY_WEIGHTS.validity * validity +
      QUALITY_WEIGHTS.uniqueness * uniqueness +
      QUALITY_WEIGHTS.consistency * consistency);

  issues.sort((a, b) => a.rowNumber - b.rowNumber || a.id - b.id);

  return {
    sessions,
    issues,
    excludedRows: [...excluded].sort((a, b) => a - b),
    score: {
      completeness,
      validity,
      uniqueness,
      consistency,
      overall,
      counts: {
        rows: n,
        cells,
        missingCells,
        checkedCells,
        invalidCells,
        duplicateRows,
        inconsistentRows: inconsistentRowSet.size,
      },
    },
  };
}

export function buildDataset(text: string, name: string, source: Dataset["source"], loadedAt: string): { dataset: Dataset | null; structure: StructureResult } {
  const structure = parseCsv(text);
  if (!structure.ok) return { dataset: null, structure };
  const result = assessAndClean(structure.rows);
  if (result.sessions.length === 0) {
    return {
      dataset: null,
      structure: { ...structure, ok: false, errors: [...structure.errors, "No records passed validation (every row is missing an ID or a valid date)."] },
    };
  }
  return {
    dataset: {
      name,
      source,
      loadedAt,
      headers: structure.headers,
      rawRows: structure.rows,
      structureWarnings: structure.warnings,
      ...result,
    },
    structure,
  };
}
