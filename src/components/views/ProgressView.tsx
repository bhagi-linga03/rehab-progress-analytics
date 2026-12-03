"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import { CartesianGrid, ComposedChart, ErrorBar, Line, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";
import { useData } from "@/context/DataContext";
import { applyFilters, baselineComparison, metricTrend } from "@/lib/analytics";
import { TREND_TEXT, shortReason } from "@/lib/plain";
import { type NumericKey, romRangeFor } from "@/lib/schema";
import { fmt, fmtSigned, mean, nums } from "@/lib/stats";
import { C, ChartBox, axisProps, fmtTooltip } from "../charts";
import { Button, Card, DataGate, EmptyState, PageHeader, StatCard, cx, inputClass } from "../ui";

const METRICS: { key: NumericKey; label: string; unit: string; color: string }[] = [
  { key: "completion", label: "Completion", unit: "%", color: C.teal },
  { key: "rom", label: "Range of motion", unit: "°", color: C.blue },
  { key: "consistency", label: "Consistency", unit: "", color: C.navy },
  { key: "durationMin", label: "Session length", unit: " min", color: C.violet },
];

export function ProgressView() {
  return (
    <>
      <PageHeader title="Progress" subtitle="Follow one fictional participant session by session, and see what the model expects next." />
      <DataGate>
        <ProgressBody />
      </DataGate>
    </>
  );
}

function ProgressBody() {
  const { dataset, participants, selectedParticipant, setSelectedParticipant, flags, model } = useData();
  const [metric, setMetric] = useState<NumericKey>("completion");
  const pid = selectedParticipant;
  const idx = pid ? participants.indexOf(pid) : -1;

  const list = useMemo(
    () => (dataset && pid ? applyFilters(dataset.sessions, { from: "", to: "", exercise: "all", participant: pid }) : []),
    [dataset, pid],
  );
  const forecast = pid ? model?.forecasts.get(pid) : undefined;
  const m = METRICS.find((x) => x.key === metric)!;

  const data = useMemo(() => {
    const rows: Record<string, unknown>[] = list.map((s, i) => ({ n: `#${i + 1}`, date: s.date, value: s[metric] }));
    if (metric === "completion" && forecast) {
      if (rows.length) rows[rows.length - 1].next = rows[rows.length - 1].value;
      rows.push({ n: "Next", date: "estimate", next: forecast.predicted, range: [forecast.predicted - forecast.lower, forecast.upper - forecast.predicted] });
    }
    return rows;
  }, [list, metric, forecast]);

  if (!pid) return <EmptyState title="No participants in this dataset" />;
  if (!list.length) return <EmptyState title={`No sessions for ${pid}`} />;

  const trend = metricTrend(list, "completion");
  const t = TREND_TEXT[trend.direction];
  const cmp = baselineComparison(list, "completion");
  const pFlags = flags.filter((f) => f.participantId === pid);
  const avg = mean(nums(list.map((s) => s[metric])));
  const domain: [number | string, number | string] = metric === "rom" ? romRangeFor(list[0].exerciseType) : metric === "durationMin" ? [0, "auto"] : [0, 100];
  const typicalError = model?.test?.mae;

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <label htmlFor="pg-p" className="sr-only">
          Participant
        </label>
        <div className="w-36">
          <select id="pg-p" className={`${inputClass} font-mono`} value={pid} onChange={(e) => setSelectedParticipant(e.target.value)}>
            {participants.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
        <Button onClick={() => setSelectedParticipant(participants[idx - 1])} disabled={idx <= 0} aria-label="Previous participant">
          <ChevronLeft className="h-4 w-4" aria-hidden />
        </Button>
        <Button onClick={() => setSelectedParticipant(participants[idx + 1])} disabled={idx >= participants.length - 1} aria-label="Next participant">
          <ChevronRight className="h-4 w-4" aria-hidden />
        </Button>
        <span className="text-sm text-slate-500">
          {[...new Set(list.map((s) => s.exerciseType))].join(", ")} · {list.length} sessions · {list[0].date} → {list[list.length - 1].date}
        </span>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Latest completion" value={fmt(list[list.length - 1].completion, 0, "%")} />
        <StatCard label="Change since start" value={`${fmtSigned(cmp.change, 0)} pts`} hint="last 3 vs first 3 sessions" />
        <StatCard
          label="Direction"
          value={
            <span className={t.tone === "up" ? "text-teal-700" : t.tone === "down" ? "text-amber-700" : undefined}>
              {t.arrow} {t.label}
            </span>
          }
        />
        <div className="rounded-xl border border-violet-200 bg-violet-50 p-4 shadow-sm">
          <p className="flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-violet-700">
            <Sparkles className="h-3.5 w-3.5" aria-hidden /> Next session estimate
          </p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-navy-900">{forecast ? `${fmt(forecast.predicted, 0)}%` : "—"}</p>
          <p className="mt-1 text-xs text-violet-800">{forecast ? `likely between ${fmt(forecast.lower, 0)}% and ${fmt(forecast.upper, 0)}%` : "needs at least 3 sessions"}</p>
        </div>
      </div>

      <div className="mb-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2" title={`${m.label} over time`}>
          <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Choose what to show">
            {METRICS.map((x) => (
              <button
                key={x.key}
                type="button"
                aria-pressed={metric === x.key}
                onClick={() => setMetric(x.key)}
                className={cx(
                  "rounded-full px-3 py-1 text-sm font-medium ring-1 ring-inset",
                  metric === x.key ? "bg-navy-800 text-white ring-navy-800" : "bg-white text-slate-600 ring-slate-300 hover:bg-slate-50",
                )}
              >
                {x.label}
              </button>
            ))}
          </div>
          <ChartBox label={`${m.label} for ${pid} across sessions`} height={300}>
            <ComposedChart data={data} margin={{ top: 10, right: 12, left: -15, bottom: 0 }}>
              <CartesianGrid stroke={C.grid} vertical={false} />
              <XAxis dataKey="n" {...axisProps} />
              <YAxis {...axisProps} domain={domain} />
              <Tooltip
                formatter={(v, name) => (Array.isArray(v) ? null : [`${fmtTooltip(v)}${m.unit}`, name === "next" ? "Estimate" : m.label])}
                labelFormatter={(_, p) => {
                  const r = p?.[0]?.payload as { n?: string; date?: string } | undefined;
                  return r ? `${r.n} · ${r.date}` : "";
                }}
              />
              {avg !== null && <ReferenceLine y={avg} stroke="#94a3b8" strokeDasharray="3 4" label={{ value: "average", position: "insideTopLeft", fontSize: 11, fill: "#94a3b8" }} />}
              <Line dataKey="value" stroke={m.color} strokeWidth={2.5} dot={{ r: 3.5 }} connectNulls isAnimationActive={false} />
              {metric === "completion" && forecast && (
                <Line dataKey="next" stroke={C.violet} strokeWidth={2} strokeDasharray="5 4" dot={{ r: 5, fill: C.violet }} isAnimationActive={false}>
                  <ErrorBar dataKey="range" width={10} strokeWidth={2} stroke={C.violet} direction="y" />
                </Line>
              )}
            </ComposedChart>
          </ChartBox>
          {metric === "completion" && forecast && (
            <p className="mt-2 text-xs text-slate-500">
              The purple point is the model&apos;s estimate for the next session. On people it had never seen, it was typically off by about{" "}
              {fmt(typicalError, 0)} points, so treat it as a rough guide.
            </p>
          )}
        </Card>

        <Card title="What we noticed">
          {pFlags.length === 0 ? (
            <p className="text-sm text-slate-600">Nothing unusual in this person&apos;s recent sessions.</p>
          ) : (
            <ul className="space-y-3">
              {pFlags.map((f) => (
                <li key={f.key} className={cx("rounded-lg border-l-4 bg-slate-50 p-3", f.level === "review" ? "border-amber-400" : "border-blue-300")}>
                  <p className="text-sm font-medium text-slate-800">{shortReason(f)}</p>
                  <p className="mt-1 text-xs text-slate-600">{f.detail}</p>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 text-xs text-slate-400">Each alert compares the person only with their own earlier sessions. These are observations, not medical judgements.</p>
        </Card>
      </div>

      <details className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <summary className="cursor-pointer text-sm font-semibold text-navy-900">See all {list.length} sessions</summary>
        <div className="relative -mx-5 mt-4 overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="border-y border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                {["#", "Date", "Completion %", "Range of motion °", "Consistency", "Minutes", "Reps", "Status"].map((h) => (
                  <th key={h} className="whitespace-nowrap px-3 py-2 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {list.map((s, i) => (
                <tr key={s.sessionId}>
                  <td className="px-3 py-1.5 text-slate-400">{i + 1}</td>
                  <td className="px-3 py-1.5">{s.date}</td>
                  <td className="px-3 py-1.5">{fmt(s.completion)}</td>
                  <td className="px-3 py-1.5">{fmt(s.rom)}</td>
                  <td className="px-3 py-1.5">{fmt(s.consistency)}</td>
                  <td className="px-3 py-1.5">{fmt(s.durationMin)}</td>
                  <td className="px-3 py-1.5">{fmt(s.reps, 0)}</td>
                  <td className="px-3 py-1.5">{s.status ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}
