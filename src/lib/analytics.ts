/** Descriptive and longitudinal analytics over cleaned sessions. */
import { dayToIso, parseIsoDate } from "./ingest";
import type { NumericKey, Session } from "./schema";
import { type LinearFit, isNum, linearFit, mean, nums } from "./stats";

export interface Filters {
  from: string; // "" = open
  to: string;
  exercise: string; // "all" or exercise name
  participant: string; // "all" or participant id
}

export const DEFAULT_FILTERS: Filters = { from: "", to: "", exercise: "all", participant: "all" };

export function applyFilters(sessions: Session[], f: Filters): Session[] {
  const from = f.from ? parseIsoDate(f.from) : null;
  const to = f.to ? parseIsoDate(f.to) : null;
  return sessions.filter(
    (s) =>
      (from === null || s.day >= from) &&
      (to === null || s.day <= to) &&
      (f.exercise === "all" || s.exerciseType === f.exercise) &&
      (f.participant === "all" || s.participantId === f.participant),
  );
}

export function groupByParticipant(sessions: Session[]): Map<string, Session[]> {
  const m = new Map<string, Session[]>();
  for (const s of sessions) {
    const list = m.get(s.participantId);
    if (list) list.push(s);
    else m.set(s.participantId, [s]);
  }
  for (const list of m.values()) list.sort((a, b) => a.day - b.day || a.rowNumber - b.rowNumber);
  return new Map([...m.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

export type TrendDirection = "upward" | "downward" | "no_clear_trend" | "insufficient";

export const TREND_LABELS: Record<TrendDirection, string> = {
  upward: "Upward trend",
  downward: "Downward trend",
  no_clear_trend: "No clear trend",
  insufficient: "Insufficient data",
};

export const MIN_SESSIONS_FOR_TREND = 4;

export interface Trend {
  direction: TrendDirection;
  fit: LinearFit | null;
  n: number;
}

/**
 * Trend of a metric across a participant's sessions: OLS slope of the metric
 * against session number. A direction is reported only when the 95% CI of the
 * slope excludes zero; this is a statistical description of the recorded
 * values, not a clinical judgement.
 */
export function metricTrend(sessions: Session[], key: NumericKey): Trend {
  const xs: number[] = [];
  const ys: number[] = [];
  sessions.forEach((s, i) => {
    const v = s[key];
    if (isNum(v)) {
      xs.push(i + 1);
      ys.push(v);
    }
  });
  if (ys.length < MIN_SESSIONS_FOR_TREND) return { direction: "insufficient", fit: linearFit(xs, ys), n: ys.length };
  const fit = linearFit(xs, ys);
  if (!fit || !fit.ci95) return { direction: "insufficient", fit, n: ys.length };
  const direction: TrendDirection = fit.ci95[0] > 0 ? "upward" : fit.ci95[1] < 0 ? "downward" : "no_clear_trend";
  return { direction, fit, n: ys.length };
}

export interface ParticipantSummary {
  participantId: string;
  exerciseTypes: string[];
  sessions: number;
  firstDate: string;
  latestDate: string;
  latestCompletion: number | null;
  latestRom: number | null;
  latestConsistency: number | null;
  meanCompletion: number | null;
  baselineCompletion: number | null; // mean of first 3 sessions
  recentCompletion: number | null; // mean of last 3 sessions
  completionTrend: Trend;
}

function lastNonNull(sessions: Session[], key: NumericKey): number | null {
  for (let i = sessions.length - 1; i >= 0; i--) {
    const v = sessions[i][key];
    if (isNum(v)) return v;
  }
  return null;
}

export function summariseParticipant(id: string, list: Session[]): ParticipantSummary {
  const comp = list.map((s) => s.completion);
  return {
    participantId: id,
    exerciseTypes: [...new Set(list.map((s) => s.exerciseType))],
    sessions: list.length,
    firstDate: list[0].date,
    latestDate: list[list.length - 1].date,
    latestCompletion: lastNonNull(list, "completion"),
    latestRom: lastNonNull(list, "rom"),
    latestConsistency: lastNonNull(list, "consistency"),
    meanCompletion: mean(nums(comp)),
    baselineCompletion: mean(nums(comp.slice(0, 3))),
    recentCompletion: mean(nums(comp.slice(-3))),
    completionTrend: metricTrend(list, "completion"),
  };
}

export function participantSummaries(sessions: Session[]): ParticipantSummary[] {
  return [...groupByParticipant(sessions).entries()].map(([id, list]) => summariseParticipant(id, list));
}

export interface OverviewMetrics {
  participants: number;
  sessions: number;
  avgCompletion: number | null;
  avgDuration: number | null;
  avgConsistency: number | null;
  downwardTrendParticipants: number;
  trendCounts: Record<TrendDirection, number>;
  dateRange: [string, string] | null;
}

export function overviewMetrics(sessions: Session[], summaries: ParticipantSummary[]): OverviewMetrics {
  const trendCounts: Record<TrendDirection, number> = { upward: 0, downward: 0, no_clear_trend: 0, insufficient: 0 };
  for (const s of summaries) trendCounts[s.completionTrend.direction]++;
  const days = sessions.map((s) => s.day);
  return {
    participants: summaries.length,
    sessions: sessions.length,
    avgCompletion: mean(nums(sessions.map((s) => s.completion))),
    avgDuration: mean(nums(sessions.map((s) => s.durationMin))),
    avgConsistency: mean(nums(sessions.map((s) => s.consistency))),
    downwardTrendParticipants: trendCounts.downward,
    trendCounts,
    dateRange: days.length ? [dayToIso(Math.min(...days)), dayToIso(Math.max(...days))] : null,
  };
}

/** Weekly (Monday-start) aggregates across all filtered sessions. */
export function weeklySeries(sessions: Session[]) {
  const weeks = new Map<number, Session[]>();
  for (const s of sessions) {
    // 1970-01-01 was a Thursday; shift so weeks start on Monday.
    const weekStart = s.day - ((s.day + 3) % 7);
    const list = weeks.get(weekStart);
    if (list) list.push(s);
    else weeks.set(weekStart, [s]);
  }
  return [...weeks.entries()]
    .sort(([a], [b]) => a - b)
    .map(([w, list]) => ({
      week: dayToIso(w),
      sessions: list.length,
      completion: mean(nums(list.map((s) => s.completion))),
      consistency: mean(nums(list.map((s) => s.consistency))),
      accuracy: mean(nums(list.map((s) => s.accuracy))),
    }));
}

export function exerciseBreakdown(sessions: Session[]) {
  const m = new Map<string, Session[]>();
  for (const s of sessions) {
    const list = m.get(s.exerciseType);
    if (list) list.push(s);
    else m.set(s.exerciseType, [s]);
  }
  return [...m.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([exercise, list]) => ({
      exercise,
      sessions: list.length,
      participants: new Set(list.map((s) => s.participantId)).size,
      completion: mean(nums(list.map((s) => s.completion))),
      consistency: mean(nums(list.map((s) => s.consistency))),
    }));
}

export function completionHistogram(sessions: Session[], binWidth = 10) {
  const bins: { range: string; count: number; lo: number }[] = [];
  for (let lo = 0; lo < 100; lo += binWidth) bins.push({ range: `${lo}–${lo + binWidth}`, count: 0, lo });
  for (const s of sessions) {
    if (!isNum(s.completion)) continue;
    const idx = Math.min(bins.length - 1, Math.floor(s.completion / binWidth));
    bins[idx].count++;
  }
  return bins;
}

export function statusCounts(sessions: Session[]) {
  const m = new Map<string, number>();
  for (const s of sessions) m.set(s.status ?? "Missing", (m.get(s.status ?? "Missing") ?? 0) + 1);
  return [...m.entries()].map(([status, count]) => ({ status, count }));
}

/** Early-vs-recent comparison of a participant's own sessions for a metric. */
export function baselineComparison(list: Session[], key: NumericKey, window = 3) {
  const values = list.map((s) => s[key]);
  const early = nums(values.slice(0, window));
  const recent = nums(values.slice(-window));
  const em = mean(early);
  const rm = mean(recent);
  return {
    early: em,
    recent: rm,
    change: isNum(em) && isNum(rm) ? rm - em : null,
    changePct: isNum(em) && isNum(rm) && em !== 0 ? ((rm - em) / Math.abs(em)) * 100 : null,
    overlapping: list.length < window * 2,
  };
}
