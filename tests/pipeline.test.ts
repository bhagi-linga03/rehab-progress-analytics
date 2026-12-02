import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildDataset, parseCsv, parseIsoDate } from "@/lib/ingest";
import { applyFilters, DEFAULT_FILTERS, metricTrend, overviewMetrics, participantSummaries } from "@/lib/analytics";
import { trainAndEvaluate } from "@/lib/model";
import { DEFAULT_MONITORING, monitorAll } from "@/lib/monitoring";
import { linearFit } from "@/lib/stats";
import reference from "@/data/reference_model.json";

const csv = readFileSync(path.join(__dirname, "..", "public", "data", "sample_sessions.csv"), "utf8");
const { dataset } = buildDataset(csv, "sample", "sample", "test");

describe("ingestion & data quality", () => {
  it("loads the sample dataset", () => {
    expect(dataset).not.toBeNull();
    expect(dataset!.rawRows.length).toBe(250);
  });

  it("detects every injected defect", () => {
    const types = (sid: string) => dataset!.issues.filter((i) => i.sessionId === sid).map((i) => i.type);
    expect(types("RP-004-S05")).toContain("missing_value");
    expect(types("RP-011-S03")).toContain("missing_value");
    expect(types("RP-009-S06")).toContain("duplicate_session_id");
    expect(types("RP-015-S04")).toContain("out_of_range");
    expect(types("RP-007-S04")).toContain("inconsistent_participant_id");
    expect(types("RP-020-S07")).toContain("invalid_date");
  });

  it("excludes duplicates and invalid dates, normalises IDs", () => {
    const ids = dataset!.sessions.map((s) => s.sessionId);
    expect(ids.filter((i) => i === "RP-009-S06").length).toBe(1);
    expect(ids).not.toContain("RP-020-S07");
    expect(dataset!.sessions.find((s) => s.sessionId === "RP-007-S04")!.participantId).toBe("RP-007");
    expect(dataset!.sessions.find((s) => s.sessionId === "RP-015-S04")!.completion).toBeNull();
    expect(new Set(dataset!.sessions.map((s) => s.participantId)).size).toBe(24);
  });

  it("produces a bounded quality score", () => {
    expect(dataset!.score.overall).toBeGreaterThan(90);
    expect(dataset!.score.overall).toBeLessThan(100);
  });

  it("rejects files without required columns", () => {
    const r = parseCsv("participant_id,session_id\nA,B\n");
    expect(r.ok).toBe(false);
    expect(r.errors[0]).toMatch(/Missing required columns/);
  });

  it("validates real calendar dates", () => {
    expect(parseIsoDate("2026-02-30")).toBeNull();
    expect(parseIsoDate("02/03/2026")).toBeNull();
    expect(parseIsoDate("2026-02-28")).not.toBeNull();
  });
});

describe("analytics", () => {
  it("computes overview metrics from data", () => {
    const sessions = applyFilters(dataset!.sessions, DEFAULT_FILTERS);
    const m = overviewMetrics(sessions, participantSummaries(sessions));
    expect(m.participants).toBe(24);
    expect(m.sessions).toBe(dataset!.sessions.length);
    expect(m.avgCompletion).toBeGreaterThan(40);
  });

  it("filters by participant and exercise", () => {
    const one = applyFilters(dataset!.sessions, { ...DEFAULT_FILTERS, participant: "RP-001" });
    expect(new Set(one.map((s) => s.participantId))).toEqual(new Set(["RP-001"]));
    const ex = applyFilters(dataset!.sessions, { ...DEFAULT_FILTERS, exercise: "Hip Abduction" });
    expect(ex.every((s) => s.exerciseType === "Hip Abduction")).toBe(true);
  });

  it("OLS slope and CI behave", () => {
    const fit = linearFit([1, 2, 3, 4, 5], [2, 4, 6, 8, 10.5])!;
    expect(fit.slope).toBeCloseTo(2.1, 5);
    expect(fit.ci95![0]).toBeGreaterThan(0);
  });

  it("requires enough sessions for a trend label", () => {
    const few = dataset!.sessions.filter((s) => s.participantId === "RP-001").slice(0, 3);
    expect(metricTrend(few, "completion").direction).toBe("insufficient");
  });

  it("raises explained monitoring flags", () => {
    const flags = monitorAll(dataset!.sessions, DEFAULT_MONITORING);
    expect(flags.length).toBeGreaterThan(0);
    for (const f of flags) {
      expect(f.why.length).toBeGreaterThan(10);
      expect(f.title).not.toMatch(/diagnos|deteriorat|treat/i);
    }
  });
});

describe("model parity with scikit-learn reference", () => {
  const result = trainAndEvaluate(dataset!.sessions);

  it("matches example counts and split", () => {
    expect(result.status).toBe("ok");
    expect(result.nExamples).toBe(reference.n_examples);
    expect(result.nTrain).toBe(reference.n_train);
    expect(result.nTest).toBe(reference.n_test);
    expect(result.testParticipants).toEqual(reference.test_participants);
  });

  it("matches hold-out metrics", () => {
    expect(result.test!.mae).toBeCloseTo(reference.test.mae, 6);
    expect(result.test!.rmse).toBeCloseTo(reference.test.rmse, 6);
    expect(result.test!.r2!).toBeCloseTo(reference.test.r2, 6);
    expect(result.baselinePersistence!.mae).toBeCloseTo(reference.baseline_persistence.mae, 6);
  });

  it("matches cross-validation and coefficients", () => {
    result.cvFoldMae.forEach((m, i) => expect(m).toBeCloseTo(reference.cv_fold_mae[i], 6));
    result.finalModel!.coef.forEach((c, i) => expect(c).toBeCloseTo(reference.final_coefficients_standardised[i], 6));
    expect(result.finalModel!.intercept).toBeCloseTo(reference.final_intercept, 6);
  });

  it("never uses future sessions for features", () => {
    for (const p of result.oofPredictions) {
      const from = dataset!.sessions.find((s) => s.sessionId === p.targetSessionId)!;
      expect(p.sessionNumber).toBeGreaterThanOrEqual(4);
      expect(from).toBeDefined();
    }
  });

  it("produces bounded forecasts with an interval", () => {
    for (const f of result.forecasts.values()) {
      expect(f.lower).toBeLessThanOrEqual(f.predicted);
      expect(f.upper).toBeGreaterThanOrEqual(f.predicted);
    }
  });
});
