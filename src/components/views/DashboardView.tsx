"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Activity, CalendarRange, ChevronRight, Clock, Download, Gauge, TrendingDown, Users } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, Tooltip, XAxis, YAxis } from "recharts";
import { useData } from "@/context/DataContext";
import { completionHistogram, exerciseBreakdown, weeklySeries, TREND_LABELS, type TrendDirection } from "@/lib/analytics";
import { downloadCsv } from "@/lib/export";
import { sessionsToRows } from "@/lib/sessionExport";
import { participantFlagStatus } from "@/lib/monitoring";
import { fmt } from "@/lib/stats";
import { C, ChartBox, axisProps, fmtTooltip } from "../charts";
import { FilterBar } from "../FilterBar";
import { Button, Card, DataGate, EmptyState, StatCard } from "../ui";

const WORKFLOW = [
  { href: "/", label: "Dashboard" },
  { href: "/participants", label: "Participants" },
  { href: "/analysis", label: "Participant Analysis" },
  { href: "/predictive", label: "Predictive Analytics" },
  { href: "/data-quality", label: "Data Quality" },
  { href: "/methodology", label: "Methodology" },
];

function Hero() {
  return (
    <div className="mb-6 rounded-2xl bg-navy-900 px-6 py-7 text-white shadow-sm">
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Rehabilitation Progress Analytics</h1>
      <p className="mt-2 max-w-3xl text-navy-100">
        An interactive demonstration of movement-performance monitoring, longitudinal analytics, and predictive modeling.
      </p>
      <p className="mt-3 text-sm text-teal-200">All records shown are synthetic. A sample dataset loads automatically; you can upload your own CSV on the Data &amp; Upload page.</p>
      <ol className="mt-5 flex flex-wrap items-center gap-1 text-sm" aria-label="Suggested workflow">
        {WORKFLOW.map((w, i) => (
          <li key={w.href} className="flex items-center gap-1">
            <Link href={w.href} className="rounded-md bg-white/10 px-2.5 py-1 hover:bg-white/20">
              <span className="mr-1 text-teal-300">{i + 1}.</span>
              {w.label}
            </Link>
            {i < WORKFLOW.length - 1 && <ChevronRight className="h-4 w-4 text-navy-200" aria-hidden />}
          </li>
        ))}
      </ol>
    </div>
  );
}

export function DashboardView() {
  return (
    <>
      <Hero />
      <DataGate>
        <DashboardBody />
      </DataGate>
    </>
  );
}

function DashboardBody() {
  const { sessions, summaries, overview, flags, filtersActive } = useData();
  const weekly = useMemo(() => weeklySeries(sessions), [sessions]);
  const byExercise = useMemo(() => exerciseBreakdown(sessions), [sessions]);
  const hist = useMemo(() => completionHistogram(sessions), [sessions]);
  const trendData = useMemo(
    () => overview && (Object.keys(TREND_LABELS) as TrendDirection[]).map((d) => ({ trend: TREND_LABELS[d], participants: overview.trendCounts[d] })),
    [overview],
  );
  const reviewCount = useMemo(() => {
    const by = new Map<string, typeof flags>();
    for (const f of flags) by.set(f.participantId, [...(by.get(f.participantId) ?? []), f]);
    return [...by.values()].filter((l) => participantFlagStatus(l) === "review").length;
  }, [flags]);

  if (!overview) return null;

  return (
    <>
      <FilterBar />
      {sessions.length === 0 ? (
        <EmptyState title="No sessions match the current filters">Adjust or reset the filters above.</EmptyState>
      ) : (
        <>
          <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
            <StatCard label="Participants" value={overview.participants} icon={<Users className="h-4 w-4" />} hint="fictional IDs" />
            <StatCard
              label="Sessions"
              value={overview.sessions}
              icon={<CalendarRange className="h-4 w-4" />}
              hint={overview.dateRange ? `${overview.dateRange[0]} – ${overview.dateRange[1]}` : undefined}
            />
            <StatCard label="Avg. movement completion" value={fmt(overview.avgCompletion, 1, "%")} icon={<Gauge className="h-4 w-4" />} tag="calculated" />
            <StatCard label="Avg. session duration" value={fmt(overview.avgDuration, 1, " min")} icon={<Clock className="h-4 w-4" />} tag="calculated" />
            <StatCard label="Avg. consistency score" value={fmt(overview.avgConsistency, 1)} icon={<Activity className="h-4 w-4" />} tag="calculated" />
            <StatCard
              label="Downward completion trends"
              value={overview.downwardTrendParticipants}
              icon={<TrendingDown className="h-4 w-4" />}
              hint={<span>of {overview.participants} participants · 95% CI of slope &lt; 0</span>}
            />
          </div>

          <div className="mb-6 grid gap-6 lg:grid-cols-2">
            <Card title="Weekly average performance" description="Mean across all sessions in each calendar week (Monday start)." tag="calculated">
              <ChartBox label="Line chart of weekly average movement completion, consistency and accuracy">
                <LineChart data={weekly} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
                  <CartesianGrid stroke={C.grid} vertical={false} />
                  <XAxis dataKey="week" {...axisProps} tickFormatter={(v: string) => v.slice(5)} />
                  <YAxis {...axisProps} domain={[0, 100]} />
                  <Tooltip formatter={fmtTooltip} labelFormatter={(l) => `Week of ${l}`} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line isAnimationActive={false} type="monotone" dataKey="completion" name="Completion %" stroke={C.teal} strokeWidth={2} dot={false} connectNulls />
                  <Line isAnimationActive={false} type="monotone" dataKey="consistency" name="Consistency" stroke={C.blue} strokeWidth={2} dot={false} connectNulls />
                  <Line isAnimationActive={false} type="monotone" dataKey="accuracy" name="Accuracy" stroke={C.navy} strokeWidth={1.5} strokeDasharray="4 3" dot={false} connectNulls />
                </LineChart>
              </ChartBox>
            </Card>
            <Card title="Sessions and completion by exercise type" description="Session count (left axis) and mean movement completion % (right axis)." tag="calculated">
              <ChartBox label="Bar chart of sessions and mean completion by exercise type">
                <BarChart data={byExercise} margin={{ top: 5, right: 0, left: -10, bottom: 0 }}>
                  <CartesianGrid stroke={C.grid} vertical={false} />
                  <XAxis dataKey="exercise" {...axisProps} interval={0} tick={{ fontSize: 11, fill: "#475569" }} />
                  <YAxis yAxisId="l" {...axisProps} allowDecimals={false} />
                  <YAxis yAxisId="r" orientation="right" {...axisProps} domain={[0, 100]} />
                  <Tooltip formatter={fmtTooltip} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar isAnimationActive={false} yAxisId="l" dataKey="sessions" name="Sessions" fill={C.navy} radius={[4, 4, 0, 0]} />
                  <Bar isAnimationActive={false} yAxisId="r" dataKey="completion" name="Mean completion %" fill={C.teal} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ChartBox>
            </Card>
            <Card title="Distribution of session movement completion" description="Number of sessions in each 10-point band." tag="measured">
              <ChartBox label="Histogram of movement completion">
                <BarChart data={hist} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
                  <CartesianGrid stroke={C.grid} vertical={false} />
                  <XAxis dataKey="range" {...axisProps} tick={{ fontSize: 11, fill: "#475569" }} />
                  <YAxis {...axisProps} allowDecimals={false} />
                  <Tooltip formatter={fmtTooltip} labelFormatter={(l) => `Completion ${l}%`} />
                  <Bar isAnimationActive={false} dataKey="count" name="Sessions" fill={C.blue} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ChartBox>
            </Card>
            <Card
              title="Participant completion trends"
              description="Direction is assigned only when the 95% confidence interval of the per-session slope excludes zero (≥4 sessions)."
              tag="calculated"
            >
              <ChartBox label="Bar chart of participants by completion trend category" height={220}>
                <BarChart data={trendData ?? []} layout="vertical" margin={{ top: 5, right: 20, left: 30, bottom: 0 }}>
                  <CartesianGrid stroke={C.grid} horizontal={false} />
                  <XAxis type="number" {...axisProps} allowDecimals={false} />
                  <YAxis type="category" dataKey="trend" {...axisProps} width={110} />
                  <Tooltip formatter={fmtTooltip} />
                  <Bar isAnimationActive={false} dataKey="participants" name="Participants" fill={C.teal} radius={[0, 4, 4, 0]} />
                </BarChart>
              </ChartBox>
              <p className="mt-3 text-sm text-slate-600">
                <strong>{reviewCount}</strong> participant{reviewCount === 1 ? "" : "s"} in the current selection have at least one monitoring observation marked
                &ldquo;requires review&rdquo;.{" "}
                <Link href="/monitoring" className="font-medium text-teal-700 underline-offset-2 hover:underline">
                  Open trend monitoring
                </Link>
              </p>
            </Card>
          </div>

          <Card
            title="Export"
            description={`Download the ${sessions.length} cleaned sessions${filtersActive ? " matching the current filters" : ""}, or the per-participant summary.`}
          >
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => downloadCsv("filtered_sessions.csv", sessionsToRows(sessions))}>
                <Download className="h-4 w-4" aria-hidden /> Filtered sessions (CSV)
              </Button>
              <Button
                onClick={() =>
                  downloadCsv(
                    "participant_summary.csv",
                    summaries.map((s) => ({
                      participant_id: s.participantId,
                      exercise_types: s.exerciseTypes.join("; "),
                      sessions: s.sessions,
                      first_session: s.firstDate,
                      latest_session: s.latestDate,
                      latest_completion_pct: s.latestCompletion,
                      latest_rom_deg: s.latestRom,
                      latest_consistency: s.latestConsistency,
                      completion_slope_per_session: s.completionTrend.fit?.slope ?? null,
                      slope_ci95_low: s.completionTrend.fit?.ci95?.[0] ?? null,
                      slope_ci95_high: s.completionTrend.fit?.ci95?.[1] ?? null,
                      trend: TREND_LABELS[s.completionTrend.direction],
                    })),
                  )
                }
              >
                <Download className="h-4 w-4" aria-hidden /> Participant summary (CSV)
              </Button>
            </div>
          </Card>
        </>
      )}
    </>
  );
}
