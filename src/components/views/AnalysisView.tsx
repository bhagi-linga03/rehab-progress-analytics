"use client";

import Link from "next/link";
import { useMemo } from "react";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import { CartesianGrid, ComposedChart, Legend, Line, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";
import { useData } from "@/context/DataContext";
import { applyFilters, baselineComparison, metricTrend, TREND_LABELS } from "@/lib/analytics";
import { downloadCsv } from "@/lib/export";
import { RULE_LABELS } from "@/lib/monitoring";
import { METRIC_LABELS, type NumericKey, romRangeFor } from "@/lib/schema";
import { sessionsToRows } from "@/lib/sessionExport";
import { fmt, fmtSigned, mean, nums } from "@/lib/stats";
import { C, ChartBox, axisProps, fmtTooltip } from "../charts";
import { Badge, Button, Card, DataGate, EmptyState, Field, Notice, PageHeader, StatCard, TrendBadge, inputClass } from "../ui";

const TREND_METRICS: NumericKey[] = ["completion", "rom", "consistency", "variability", "accuracy", "durationMin", "reps", "fatigue"];

export function AnalysisView() {
  return (
    <>
      <PageHeader
        title="Individual progress analysis"
        subtitle="Session-by-session view of one fictional participant, compared only with that participant's own earlier sessions."
      />
      <DataGate>
        <AnalysisBody />
      </DataGate>
    </>
  );
}

function AnalysisBody() {
  const { dataset, participants, selectedParticipant, setSelectedParticipant, filters, flags, model } = useData();
  const pid = selectedParticipant;
  const idx = pid ? participants.indexOf(pid) : -1;

  const list = useMemo(
    () => (dataset && pid ? applyFilters(dataset.sessions, { ...filters, exercise: "all", participant: pid }) : []),
    [dataset, pid, filters],
  );
  const chartData = useMemo(() => {
    const fit = metricTrend(list, "completion").fit;
    return list.map((s, i) => ({
      n: i + 1,
      label: `#${i + 1} · ${s.date}`,
      date: s.date,
      completion: s.completion,
      accuracy: s.accuracy,
      rom: s.rom,
      consistency: s.consistency,
      variability: s.variability,
      duration: s.durationMin,
      reps: s.reps,
      fatigue: s.fatigue,
      trend: fit ? fit.intercept + fit.slope * (i + 1) : null,
    }));
  }, [list]);
  const trends = useMemo(() => TREND_METRICS.map((k) => ({ key: k, t: metricTrend(list, k), b: baselineComparison(list, k) })), [list]);
  const pFlags = flags.filter((f) => f.participantId === pid);
  const forecast = pid ? model?.forecasts.get(pid) : undefined;

  if (!pid) return <EmptyState title="No participants in the active dataset" />;
  const romRange = list[0] ? romRangeFor(list[0].exerciseType) : null;
  const dateFiltered = Boolean(filters.from || filters.to);
  const completion = trends[0];
  const romMean = mean(nums(list.map((s) => s.rom)));

  return (
    <>
      <div className="mb-6 flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <Field label="Participant" htmlFor="a-p" className="w-48">
          <select id="a-p" className={inputClass} value={pid} onChange={(e) => setSelectedParticipant(e.target.value)}>
            {participants.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </Field>
        <Button onClick={() => setSelectedParticipant(participants[idx - 1])} disabled={idx <= 0} aria-label="Previous participant">
          <ChevronLeft className="h-4 w-4" aria-hidden /> Prev
        </Button>
        <Button onClick={() => setSelectedParticipant(participants[idx + 1])} disabled={idx >= participants.length - 1} aria-label="Next participant">
          Next <ChevronRight className="h-4 w-4" aria-hidden />
        </Button>
        <div className="ml-auto flex flex-wrap items-center gap-2 text-sm text-slate-600">
          {list[0] && <Badge tone="navy">{[...new Set(list.map((s) => s.exerciseType))].join(", ")}</Badge>}
          {dateFiltered && <Badge tone="amber">Date filter applied ({filters.from || "start"} → {filters.to || "end"})</Badge>}
          <Button onClick={() => downloadCsv(`${pid}_sessions.csv`, sessionsToRows(list))} disabled={!list.length}>
            <Download className="h-4 w-4" aria-hidden /> Sessions CSV
          </Button>
        </div>
      </div>

      {list.length === 0 ? (
        <EmptyState title={`No sessions for ${pid} in the selected date range`}>Reset the date filter on the Dashboard to see the full history.</EmptyState>
      ) : (
        <>
          <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Sessions analysed" value={list.length} hint={`${list[0].date} → ${list[list.length - 1].date}`} />
            <StatCard
              label="Completion: first 3 vs last 3"
              value={`${fmt(completion.b.early)} → ${fmt(completion.b.recent)}%`}
              hint={<span>change {fmtSigned(completion.b.change)} pts</span>}
              tag="calculated"
            />
            <StatCard
              label="Completion slope"
              value={`${fmtSigned(completion.t.fit?.slope, 2)} pts/session`}
              hint={<TrendBadge direction={completion.t.direction} />}
              tag="calculated"
            />
            <StatCard
              label="Next-session estimate"
              value={forecast ? `${fmt(forecast.predicted)}%` : "—"}
              hint={
                forecast ? (
                  <span>
                    80% interval {fmt(forecast.lower)}–{fmt(forecast.upper)} ·{" "}
                    <Link className="text-teal-700 hover:underline" href="/predictive">
                      details
                    </Link>
                  </span>
                ) : (
                  "model unavailable"
                )
              }
              tag="predicted"
            />
          </div>
          {completion.b.overlapping && (
            <div className="mb-6">
              <Notice tone="neutral">Fewer than 6 sessions: the &ldquo;first 3&rdquo; and &ldquo;last 3&rdquo; windows overlap, so the comparison is less informative.</Notice>
            </div>
          )}

          <div className="mb-6 grid gap-6 lg:grid-cols-2">
            <Card title="Movement completion and accuracy" description="Dashed line: least-squares trend of completion across sessions." tag="measured">
              <ChartBox label={`Line chart of movement completion and accuracy for ${pid}`}>
                <ComposedChart data={chartData} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
                  <CartesianGrid stroke={C.grid} vertical={false} />
                  <XAxis dataKey="n" {...axisProps} />
                  <YAxis {...axisProps} domain={[0, 100]} />
                  <Tooltip formatter={fmtTooltip} labelFormatter={(_, p) => (p?.[0]?.payload as { label?: string } | undefined)?.label ?? ""} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line isAnimationActive={false} dataKey="completion" name="Completion %" stroke={C.teal} strokeWidth={2} connectNulls />
                  <Line isAnimationActive={false} dataKey="accuracy" name="Accuracy" stroke={C.navy} strokeWidth={1.5} dot={{ r: 2 }} connectNulls />
                  <Line isAnimationActive={false} dataKey="trend" name="Completion trend (OLS)" stroke={C.slate} strokeDasharray="5 4" dot={false} />
                </ComposedChart>
              </ChartBox>
            </Card>
            <Card
              title="Range of motion"
              description={romRange ? `Documented measurement range for this exercise: ${romRange[0]}–${romRange[1]}°. Dotted line: personal mean.` : undefined}
              tag="measured"
            >
              <ChartBox label={`Line chart of range of motion for ${pid}`}>
                <ComposedChart data={chartData} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
                  <CartesianGrid stroke={C.grid} vertical={false} />
                  <XAxis dataKey="n" {...axisProps} />
                  <YAxis {...axisProps} domain={romRange ?? ["auto", "auto"]} />
                  <Tooltip formatter={fmtTooltip} labelFormatter={(_, p) => (p?.[0]?.payload as { label?: string } | undefined)?.label ?? ""} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  {romMean !== null && <ReferenceLine y={romMean} stroke={C.slate} strokeDasharray="2 3" />}
                  <Line isAnimationActive={false} dataKey="rom" name="Range of motion °" stroke={C.blue} strokeWidth={2} connectNulls />
                </ComposedChart>
              </ChartBox>
            </Card>
            <Card title="Consistency and variability" description="Consistency (left axis, higher = more repeatable); variability % CV (right axis)." tag="measured">
              <ChartBox label={`Line chart of consistency and variability for ${pid}`}>
                <ComposedChart data={chartData} margin={{ top: 5, right: 0, left: -10, bottom: 0 }}>
                  <CartesianGrid stroke={C.grid} vertical={false} />
                  <XAxis dataKey="n" {...axisProps} />
                  <YAxis yAxisId="l" {...axisProps} domain={[0, 100]} />
                  <YAxis yAxisId="r" orientation="right" {...axisProps} />
                  <Tooltip formatter={fmtTooltip} labelFormatter={(_, p) => (p?.[0]?.payload as { label?: string } | undefined)?.label ?? ""} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line isAnimationActive={false} yAxisId="l" dataKey="consistency" name="Consistency" stroke={C.teal} strokeWidth={2} connectNulls />
                  <Line isAnimationActive={false} yAxisId="r" dataKey="variability" name="Variability % CV" stroke={C.amber} strokeWidth={2} connectNulls />
                </ComposedChart>
              </ChartBox>
            </Card>
            <Card title="Session duration and repetitions" description="Duration in minutes (left axis); repetition count (right axis)." tag="measured">
              <ChartBox label={`Line chart of session duration and repetitions for ${pid}`}>
                <ComposedChart data={chartData} margin={{ top: 5, right: 0, left: -10, bottom: 0 }}>
                  <CartesianGrid stroke={C.grid} vertical={false} />
                  <XAxis dataKey="n" {...axisProps} />
                  <YAxis yAxisId="l" {...axisProps} />
                  <YAxis yAxisId="r" orientation="right" {...axisProps} />
                  <Tooltip formatter={fmtTooltip} labelFormatter={(_, p) => (p?.[0]?.payload as { label?: string } | undefined)?.label ?? ""} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line isAnimationActive={false} yAxisId="l" dataKey="duration" name="Duration (min)" stroke={C.navy} strokeWidth={2} connectNulls />
                  <Line isAnimationActive={false} yAxisId="r" dataKey="reps" name="Repetitions" stroke={C.violet} strokeWidth={1.5} connectNulls />
                </ComposedChart>
              </ChartBox>
            </Card>
          </div>
          <p className="-mt-3 mb-6 text-xs text-slate-500">X-axis: session number within the selected period. Hover a point to see the session date.</p>

          <div className="mb-6 grid gap-6 lg:grid-cols-5">
            <Card className="lg:col-span-3" title="Comparison with earlier sessions" description="Each metric: mean of first 3 vs last 3 sessions, and least-squares slope per session with its 95% CI." tag="calculated">
              <div className="relative -mx-5 overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="border-y border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-3 py-2 font-medium">Metric</th>
                      <th className="px-3 py-2 text-right font-medium">First 3</th>
                      <th className="px-3 py-2 text-right font-medium">Last 3</th>
                      <th className="px-3 py-2 text-right font-medium">Change</th>
                      <th className="px-3 py-2 text-right font-medium">Slope / session (95% CI)</th>
                      <th className="px-3 py-2 font-medium">Statistical trend</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {trends.map(({ key, t, b }) => (
                      <tr key={key}>
                        <td className="px-3 py-2 text-slate-700">{METRIC_LABELS[key]}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{fmt(b.early)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{fmt(b.recent)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{fmtSigned(b.change)}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                          {fmtSigned(t.fit?.slope, 2)}
                          {t.fit?.ci95 && (
                            <span className="text-slate-400">
                              {" "}
                              ({t.fit.ci95[0].toFixed(2)}, {t.fit.ci95[1].toFixed(2)})
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <Badge tone={t.direction === "upward" ? "teal" : t.direction === "downward" ? "amber" : "slate"}>
                            {TREND_LABELS[t.direction].replace(" trend", "")}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-xs text-slate-500">
                &ldquo;Upward&rdquo; / &ldquo;Downward&rdquo; describe the direction of recorded numbers only. For variability and fatigue a higher number is not
                &ldquo;better&rdquo;. No clinical meaning (improvement or deterioration) is implied.
              </p>
            </Card>
            <Card className="lg:col-span-2" title="Monitoring observations" description="From the rule-based trend monitor (current settings).">
              {pFlags.length === 0 ? (
                <p className="text-sm text-slate-600">No rule-based observations for this participant in the selected period.</p>
              ) : (
                <ul className="space-y-3">
                  {pFlags.map((f) => (
                    <li key={f.key} className="rounded-lg border border-slate-200 p-3">
                      <div className="mb-1 flex flex-wrap items-center gap-2">
                        <Badge tone={f.level === "review" ? "amber" : "blue"}>{f.level === "review" ? "Requires review" : "Observation"}</Badge>
                        <span className="text-xs text-slate-500">{RULE_LABELS[f.rule]}</span>
                      </div>
                      <p className="text-sm font-medium text-slate-800">{f.title}</p>
                      <p className="mt-1 text-sm text-slate-600">{f.detail}</p>
                    </li>
                  ))}
                </ul>
              )}
              <Link href="/monitoring" className="mt-3 inline-block text-sm font-medium text-teal-700 hover:underline">
                Adjust monitoring rules →
              </Link>
            </Card>
          </div>

          <Card title="How the trends on this page are calculated" className="mb-6">
            <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
              <li>
                <strong>Slope:</strong> ordinary least squares of the metric against session number (1, 2, 3 …), using sessions with a valid value. Units are points per
                session.
              </li>
              <li>
                <strong>95% CI:</strong> slope ± t<sub>0.975, n−2</sub> × standard error. A direction is reported only when the interval excludes zero and the
                participant has at least 4 valid sessions; otherwise the label is &ldquo;No clear trend&rdquo; or &ldquo;Insufficient data&rdquo;.
              </li>
              <li>
                <strong>First 3 vs last 3:</strong> simple means of the earliest and most recent three sessions in the selected period, compared within the same
                participant only.
              </li>
              <li>These are descriptive statistics of synthetic data. They do not establish improvement, deterioration or any clinical status.</li>
            </ul>
          </Card>

          <Card title="Session history" tag="measured">
            <div className="relative -mx-5 overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="border-y border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    {["#", "Session", "Date", "Duration", "Reps", "ROM °", "Completion %", "Consistency", "Variability", "Accuracy", "Fatigue", "Status"].map((h) => (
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
                      <td className="px-3 py-1.5 font-mono text-xs">{s.sessionId}</td>
                      <td className="px-3 py-1.5">{s.date}</td>
                      <td className="px-3 py-1.5">{fmt(s.durationMin)}</td>
                      <td className="px-3 py-1.5">{fmt(s.reps, 0)}</td>
                      <td className="px-3 py-1.5">{fmt(s.rom)}</td>
                      <td className="px-3 py-1.5">{fmt(s.completion)}</td>
                      <td className="px-3 py-1.5">{fmt(s.consistency)}</td>
                      <td className="px-3 py-1.5">{fmt(s.variability)}</td>
                      <td className="px-3 py-1.5">{fmt(s.accuracy)}</td>
                      <td className="px-3 py-1.5">{fmt(s.fatigue, 0)}</td>
                      <td className="px-3 py-1.5">
                        {s.status ? <Badge tone={s.status === "Completed" ? "teal" : s.status === "Partial" ? "blue" : "amber"}>{s.status}</Badge> : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-slate-500">&ldquo;—&rdquo; = value missing or outside its documented range (see Data Quality).</p>
          </Card>
        </>
      )}
    </>
  );
}
