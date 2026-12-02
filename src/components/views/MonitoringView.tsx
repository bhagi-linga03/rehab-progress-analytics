"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Download, RotateCcw } from "lucide-react";
import { useData } from "@/context/DataContext";
import { downloadCsv } from "@/lib/export";
import { DEFAULT_MONITORING, type Flag, type MonitoringSettings, RULE_LABELS, type RuleId } from "@/lib/monitoring";
import { FilterBar } from "../FilterBar";
import { Badge, Button, Card, DataGate, DataTag, EmptyState, Field, PageHeader, StatCard, inputClass } from "../ui";

const SETTINGS: { key: keyof MonitoringSettings; label: string; min: number; max: number; step: number; help: string }[] = [
  { key: "consecutiveDeclines", label: "Consecutive decreases", min: 2, max: 6, step: 1, help: "Session-to-session decreases in completion required in a row." },
  { key: "minDeclinePoints", label: "Minimum decrease (points)", min: 1, max: 30, step: 1, help: "Smallest total decrease for the completion and consistency rules." },
  { key: "recentWindow", label: "Recent window (sessions)", min: 2, max: 6, step: 1, help: "Sessions compared against the participant's earlier sessions." },
  { key: "zThreshold", label: "Unusual-change |z| threshold", min: 1.5, max: 4, step: 0.1, help: "Standard deviations from the participant's own mean." },
  { key: "gapDays", label: "Long gap (days)", min: 5, max: 60, step: 1, help: "Interval treated as a missing-session gap." },
];

export function MonitoringView() {
  return (
    <>
      <PageHeader
        title="Performance trend monitoring"
        subtitle="Transparent rules that compare each participant with their own history and explain exactly why an observation was raised. These are analytic heuristics, not clinical thresholds."
      />
      <DataGate>
        <FilterBar />
        <MonitoringBody />
      </DataGate>
    </>
  );
}

function MonitoringBody() {
  const { flags, monitoring, setMonitoring, summaries, setSelectedParticipant } = useData();
  const router = useRouter();
  const [rule, setRule] = useState<"all" | RuleId>("all");
  const [level, setLevel] = useState<"all" | "review" | "observe">("all");

  const visible = useMemo(() => flags.filter((f) => (rule === "all" || f.rule === rule) && (level === "all" || f.level === level)), [flags, rule, level]);
  const grouped = useMemo(() => {
    const m = new Map<string, Flag[]>();
    for (const f of visible) m.set(f.participantId, [...(m.get(f.participantId) ?? []), f]);
    return [...m.entries()].sort((a, b) => {
      const ra = a[1].filter((f) => f.level === "review").length;
      const rb = b[1].filter((f) => f.level === "review").length;
      return rb - ra || a[0].localeCompare(b[0]);
    });
  }, [visible]);
  const counts = useMemo(() => {
    const c = Object.fromEntries(Object.keys(RULE_LABELS).map((k) => [k, 0])) as Record<RuleId, number>;
    for (const f of flags) c[f.rule]++;
    return c;
  }, [flags]);
  const reviewParticipants = new Set(flags.filter((f) => f.level === "review").map((f) => f.participantId)).size;
  const changed = JSON.stringify(monitoring) !== JSON.stringify(DEFAULT_MONITORING);

  return (
    <>
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Participants monitored" value={summaries.length} />
        <StatCard label="Participants with ≥1 review item" value={reviewParticipants} tag="calculated" />
        <StatCard label="Review observations" value={flags.filter((f) => f.level === "review").length} tag="calculated" />
        <StatCard label="Informational observations" value={flags.filter((f) => f.level === "observe").length} tag="calculated" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6">
          <Card
            title="Rule settings"
            description="Adjust the sensitivity; all observations update immediately."
            actions={
              <Button variant="ghost" onClick={() => setMonitoring(DEFAULT_MONITORING)} disabled={!changed}>
                <RotateCcw className="h-4 w-4" aria-hidden /> Defaults
              </Button>
            }
          >
            <div className="mb-3">
              <DataTag kind="human" />
            </div>
            <div className="space-y-4">
              {SETTINGS.map((s) => (
                <div key={s.key}>
                  <div className="flex items-center justify-between">
                    <label htmlFor={`m-${s.key}`} className="text-sm font-medium text-slate-700">
                      {s.label}
                    </label>
                    <span className="text-sm tabular-nums text-navy-900">{monitoring[s.key]}</span>
                  </div>
                  <input
                    id={`m-${s.key}`}
                    type="range"
                    min={s.min}
                    max={s.max}
                    step={s.step}
                    value={monitoring[s.key]}
                    onChange={(e) => setMonitoring({ ...monitoring, [s.key]: Number(e.target.value) })}
                    className="w-full accent-teal-600"
                  />
                  <p className="text-xs text-slate-500">{s.help}</p>
                </div>
              ))}
            </div>
          </Card>
          <Card title="Observations by rule">
            <ul className="space-y-1 text-sm">
              {(Object.keys(RULE_LABELS) as RuleId[]).map((r) => (
                <li key={r} className="flex justify-between">
                  <span className="text-slate-600">{RULE_LABELS[r]}</span>
                  <span className="tabular-nums font-medium">{counts[r]}</span>
                </li>
              ))}
            </ul>
          </Card>
          <Card title="Rule definitions">
            <ul className="list-disc space-y-2 pl-5 text-xs text-slate-600">
              <li>
                <strong>Consecutive completion decreases:</strong> the last <em>k</em> session-to-session changes in completion are all negative and sum to at least
                the minimum decrease.
              </li>
              <li>
                <strong>Consistency decrease / variability increase / ROM change:</strong> mean of the recent window vs mean of all earlier sessions (≥3 needed).
                Flagged when the difference ≥ max(fixed floor, 1 SD of earlier sessions). Floors: consistency = minimum decrease; variability = 2 points; ROM = 5% of
                the earlier mean.
              </li>
              <li>
                <strong>Missing / delayed sessions:</strong> an interval ≥ the long-gap setting and ≥ 2× the participant&apos;s median interval, or no session in the
                final long-gap period of the selected data.
              </li>
              <li>
                <strong>Unusual vs own history:</strong> the latest session&apos;s completion, consistency, ROM or variability has |z| ≥ threshold relative to the
                participant&apos;s earlier sessions (≥4 earlier sessions).
              </li>
            </ul>
          </Card>
        </div>

        <Card
          className="lg:col-span-2"
          title={`Observations (${visible.length})`}
          tag="calculated"
          actions={
            <Button
              onClick={() =>
                downloadCsv(
                  "monitoring_observations.csv",
                  visible.map((f) => ({
                    participant_id: f.participantId,
                    rule: RULE_LABELS[f.rule],
                    level: f.level === "review" ? "Requires review" : "Observation",
                    title: f.title,
                    detail: f.detail,
                    reason: f.why,
                    sessions: f.sessionIds.join(" "),
                  })),
                )
              }
              disabled={!visible.length}
            >
              <Download className="h-4 w-4" aria-hidden /> Export
            </Button>
          }
        >
          <div className="mb-4 grid gap-3 sm:grid-cols-2">
            <Field label="Rule" htmlFor="m-rule">
              <select id="m-rule" className={inputClass} value={rule} onChange={(e) => setRule(e.target.value as typeof rule)}>
                <option value="all">All rules</option>
                {(Object.keys(RULE_LABELS) as RuleId[]).map((r) => (
                  <option key={r} value={r}>
                    {RULE_LABELS[r]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Level" htmlFor="m-level">
              <select id="m-level" className={inputClass} value={level} onChange={(e) => setLevel(e.target.value as typeof level)}>
                <option value="all">All levels</option>
                <option value="review">Requires review</option>
                <option value="observe">Informational</option>
              </select>
            </Field>
          </div>
          {grouped.length === 0 ? (
            <EmptyState title="No observations">No participant meets the selected rules with the current settings and filters.</EmptyState>
          ) : (
            <div className="space-y-4">
              {grouped.map(([pid, list]) => (
                <div key={pid} className="rounded-lg border border-slate-200">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-4 py-2">
                    <span className="font-mono font-semibold text-navy-900">{pid}</span>
                    <button
                      type="button"
                      className="text-sm font-medium text-teal-700 hover:underline"
                      onClick={() => {
                        setSelectedParticipant(pid);
                        router.push("/analysis");
                      }}
                    >
                      View progress analysis →
                    </button>
                  </div>
                  <ul className="divide-y divide-slate-100">
                    {list.map((f) => (
                      <li key={f.key} className="px-4 py-3">
                        <div className="mb-1 flex flex-wrap items-center gap-2">
                          <Badge tone={f.level === "review" ? "amber" : "blue"}>{f.level === "review" ? "Requires review" : "Observation"}</Badge>
                          <span className="text-xs text-slate-500">{RULE_LABELS[f.rule]}</span>
                        </div>
                        <p className="text-sm font-medium text-slate-800">{f.title}</p>
                        <p className="mt-0.5 text-sm text-slate-700">{f.detail}</p>
                        <p className="mt-1 text-xs text-slate-500">
                          <span className="font-medium">Why flagged:</span> {f.why}
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
          <p className="mt-4 text-xs text-slate-500">
            Observations indicate where additional observation may be useful. They are not diagnoses, do not indicate clinical deterioration, and do not imply any
            change in therapy.
          </p>
        </Card>
      </div>
    </>
  );
}
