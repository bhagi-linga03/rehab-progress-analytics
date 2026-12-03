/** Plain-language labels used across the simplified interface. */
import type { TrendDirection } from "./analytics";
import type { Flag } from "./monitoring";

export const TREND_TEXT: Record<TrendDirection, { label: string; arrow: string; tone: "up" | "down" | "flat" }> = {
  upward: { label: "Rising", arrow: "↗", tone: "up" },
  downward: { label: "Falling", arrow: "↘", tone: "down" },
  no_clear_trend: { label: "Steady", arrow: "→", tone: "flat" },
  insufficient: { label: "Too few sessions", arrow: "·", tone: "flat" },
};

export type Status = "attention" | "clear";

export function statusOf(flags: Flag[]): Status {
  return flags.some((f) => f.level === "review") ? "attention" : "clear";
}

export const STATUS_TEXT: Record<Status, string> = {
  attention: "Needs attention",
  clear: "No alerts",
};

/** One short, plain sentence for an alert. */
export function shortReason(f: Flag): string {
  switch (f.rule) {
    case "completion_decline":
      return "Completion fell several sessions in a row";
    case "consistency_decline":
      return "Movements became less consistent";
    case "variability_increase":
      return "Movements became more variable";
    case "rom_change":
      return f.level === "review" ? "Range of motion is lower than before" : "Range of motion is higher than before";
    case "unusual_change":
      return "Last session was unusual for this person";
    case "session_gap":
      return f.title === "No recent sessions recorded" ? "No recent sessions" : "Long gap between sessions";
  }
}
