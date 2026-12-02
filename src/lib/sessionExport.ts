import type { Session } from "./schema";
import type { CsvValue } from "./export";

export function sessionsToRows(sessions: Session[]): Record<string, CsvValue>[] {
  return sessions.map((s) => ({
    participant_id: s.participantId,
    session_id: s.sessionId,
    session_date: s.date,
    exercise_type: s.exerciseType,
    duration_min: s.durationMin,
    repetition_count: s.reps,
    range_of_motion_deg: s.rom,
    movement_completion_pct: s.completion,
    consistency_score: s.consistency,
    movement_variability_pct: s.variability,
    accuracy_score: s.accuracy,
    fatigue_indicator: s.fatigue,
    completion_status: s.status,
  }));
}
