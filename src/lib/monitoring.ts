/**
 * Transparent, rule-based performance trend monitoring.
 *
 * Every rule compares a participant only with their OWN recorded history.
 * Thresholds are adjustable analytic heuristics for this demonstration; they
 * are not clinical thresholds and a flag is not a clinical finding.
 */
import { groupByParticipant } from "./analytics";
import type { NumericKey, Session } from "./schema";
import { METRIC_LABELS } from "./schema";
import { isNum, mean, median, sd } from "./stats";

export interface MonitoringSettings {
  consecutiveDeclines: number; // number of consecutive session-to-session decreases
  minDeclinePoints: number; // minimum total decrease (points) for the consecutive-decline rule
  recentWindow: number; // sessions in the "recent" window
  zThreshold: number; // |z| vs own history for the unusual-change rule
  gapDays: number; // interval considered a long gap
}

export const DEFAULT_MONITORING: MonitoringSettings = {
  consecutiveDeclines: 3,
  minDeclinePoints: 5,
  recentWindow: 3,
  zThreshold: 2.5,
  gapDays: 14,
};

export type RuleId =
  | "completion_decline"
  | "consistency_decline"
  | "variability_increase"
  | "rom_change"
  | "session_gap"
  | "unusual_change";

export const RULE_LABELS: Record<RuleId, string> = {
  completion_decline: "Consecutive completion decreases",
  consistency_decline: "Consistency decrease",
  variability_increase: "Variability increase",
  rom_change: "Range-of-motion change",
  session_gap: "Missing / delayed sessions",
  unusual_change: "Unusual vs own history",
};

export type FlagLevel = "review" | "observe";

export interface Flag {
  key: string;
  participantId: string;
  rule: RuleId;
  level: FlagLevel;
  title: string;
  detail: string;
  why: string;
  sessionIds: string[];
}

const f1 = (v: number) => v.toFixed(1);

function recentVsEarlier(list: Session[], key: NumericKey, window: number) {
  const valid = list.filter((s) => isNum(s[key]));
  if (valid.length < window + 3) return null; // need >= 3 earlier sessions as a reference
  const earlier = valid.slice(0, -window).map((s) => s[key] as number);
  const recent = valid.slice(-window);
  const em = mean(earlier)!;
  const es = sd(earlier) ?? 0;
  const rm = mean(recent.map((s) => s[key] as number))!;
  return { earlierMean: em, earlierSd: es, recentMean: rm, diff: rm - em, nEarlier: earlier.length, recent };
}

export function monitorParticipant(id: string, list: Session[], datasetEndDay: number, cfg: MonitoringSettings): Flag[] {
  const flags: Flag[] = [];
  const push = (f: Omit<Flag, "key" | "participantId">) => flags.push({ ...f, participantId: id, key: `${id}:${f.rule}:${flags.length}` });

  // 1. Consecutive decreases in movement completion.
  const comp = list.filter((s) => isNum(s.completion));
  const k = cfg.consecutiveDeclines;
  if (comp.length >= k + 1) {
    const tail = comp.slice(-(k + 1));
    const values = tail.map((s) => s.completion as number);
    const allDown = values.every((v, i) => i === 0 || v < values[i - 1]);
    const total = values[values.length - 1] - values[0];
    if (allDown && -total >= cfg.minDeclinePoints) {
      push({
        rule: "completion_decline",
        level: "review",
        title: "Performance trend requires review",
        detail: `Movement completion decreased across the last ${k} consecutive session-to-session intervals (${values.map(f1).join(" → ")}%; total ${f1(total)} points).`,
        why: `Flagged because each of the last ${k} changes was negative and the cumulative decrease (${f1(-total)} points) is at least ${cfg.minDeclinePoints} points.`,
        sessionIds: tail.map((s) => s.sessionId),
      });
    }
  }

  const w = cfg.recentWindow;

  // 2. Consistency decrease: recent mean vs own earlier sessions.
  const cons = recentVsEarlier(list, "consistency", w);
  if (cons) {
    const limit = Math.max(cfg.minDeclinePoints, cons.earlierSd);
    if (-cons.diff >= limit) {
      push({
        rule: "consistency_decline",
        level: "review",
        title: "Movement consistency decreased across recent sessions",
        detail: `Mean consistency over the last ${w} sessions is ${f1(cons.recentMean)} vs ${f1(cons.earlierMean)} across ${cons.nEarlier} earlier sessions (${f1(cons.diff)} points).`,
        why: `Flagged because the decrease is at least max(${cfg.minDeclinePoints} points, 1 SD of earlier sessions = ${f1(cons.earlierSd)}).`,
        sessionIds: cons.recent.map((s) => s.sessionId),
      });
    }
  }

  // 3. Increasing movement variability.
  const vari = recentVsEarlier(list, "variability", w);
  if (vari) {
    const limit = Math.max(2, vari.earlierSd);
    if (vari.diff >= limit) {
      push({
        rule: "variability_increase",
        level: "review",
        title: "Movement variability increased across recent sessions",
        detail: `Mean variability over the last ${w} sessions is ${f1(vari.recentMean)}% CV vs ${f1(vari.earlierMean)}% CV across ${vari.nEarlier} earlier sessions (+${f1(vari.diff)}).`,
        why: `Flagged because the increase is at least max(2 points, 1 SD of earlier sessions = ${f1(vari.earlierSd)}).`,
        sessionIds: vari.recent.map((s) => s.sessionId),
      });
    }
  }

  // 4. Range-of-motion change (either direction; decreases suggest review, increases are informational).
  const rom = recentVsEarlier(list, "rom", w);
  if (rom) {
    const limit = Math.max(0.05 * Math.abs(rom.earlierMean), rom.earlierSd);
    if (Math.abs(rom.diff) >= limit) {
      const down = rom.diff < 0;
      push({
        rule: "rom_change",
        level: down ? "review" : "observe",
        title: down ? "Range of motion lower than earlier sessions" : "Range of motion higher than earlier sessions",
        detail: `Mean range of motion over the last ${w} sessions is ${f1(rom.recentMean)}° vs ${f1(rom.earlierMean)}° across ${rom.nEarlier} earlier sessions (${rom.diff > 0 ? "+" : ""}${f1(rom.diff)}°).`,
        why: `Flagged because the change is at least max(5% of the earlier mean, 1 SD of earlier sessions) = ${f1(limit)}°.${down ? "" : " Shown for information."}`,
        sessionIds: rom.recent.map((s) => s.sessionId),
      });
    }
  }

  // 5. Missing / delayed sessions.
  if (list.length >= 2) {
    const intervals = list.slice(1).map((s, i) => ({ days: s.day - list[i].day, from: list[i], to: s }));
    const med = median(intervals.map((x) => x.days)) ?? 0;
    for (const iv of intervals) {
      if (iv.days >= cfg.gapDays && iv.days >= 2 * med) {
        push({
          rule: "session_gap",
          level: "observe",
          title: "Additional observation may be useful",
          detail: `${iv.days} days elapsed between ${iv.from.sessionId} (${iv.from.date}) and ${iv.to.sessionId} (${iv.to.date}); this participant's median interval is ${f1(med)} days.`,
          why: `Flagged because the interval is at least ${cfg.gapDays} days and at least twice the participant's median interval.`,
          sessionIds: [iv.from.sessionId, iv.to.sessionId],
        });
      }
    }
  }
  const last = list[list.length - 1];
  const sinceLast = datasetEndDay - last.day;
  if (sinceLast >= cfg.gapDays) {
    push({
      rule: "session_gap",
      level: "observe",
      title: "No recent sessions recorded",
      detail: `The latest recorded session (${last.sessionId}, ${last.date}) is ${sinceLast} days before the most recent date in the selected data.`,
      why: `Flagged because no session was recorded in the final ${cfg.gapDays}+ days of the selected period. This may reflect a completed programme or a data-capture gap.`,
      sessionIds: [last.sessionId],
    });
  }

  // 6. Latest session unusual compared with own history.
  const metrics: NumericKey[] = ["completion", "consistency", "rom", "variability"];
  for (const key of metrics) {
    const valid = list.filter((s) => isNum(s[key]));
    if (valid.length < 5) continue;
    const latest = valid[valid.length - 1];
    const history = valid.slice(0, -1).map((s) => s[key] as number);
    const m = mean(history)!;
    const s = sd(history);
    if (!s || s === 0) continue;
    const z = ((latest[key] as number) - m) / s;
    if (Math.abs(z) >= cfg.zThreshold) {
      push({
        rule: "unusual_change",
        level: "review",
        title: "Latest session differs from this participant's own history",
        detail: `${METRIC_LABELS[key]} in ${latest.sessionId} was ${f1(latest[key] as number)} vs a personal mean of ${f1(m)} (SD ${f1(s)}) over ${history.length} earlier sessions; z = ${z.toFixed(2)}.`,
        why: `Flagged because |z| ≥ ${cfg.zThreshold}. A single unusual session can reflect measurement or context differences and should be interpreted with care.`,
        sessionIds: [latest.sessionId],
      });
    }
  }

  return flags;
}

export function monitorAll(sessions: Session[], cfg: MonitoringSettings): Flag[] {
  if (sessions.length === 0) return [];
  const end = Math.max(...sessions.map((s) => s.day));
  const out: Flag[] = [];
  for (const [id, list] of groupByParticipant(sessions)) out.push(...monitorParticipant(id, list, end, cfg));
  return out;
}

export function participantFlagStatus(flags: Flag[]): "review" | "observe" | "none" {
  if (flags.some((f) => f.level === "review")) return "review";
  if (flags.length > 0) return "observe";
  return "none";
}
