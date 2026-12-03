"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { AlertCircle, ArrowRight, CalendarCheck, Gauge, Users } from "lucide-react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from "recharts";
import { useData } from "@/context/DataContext";
import { exerciseBreakdown, weeklySeries } from "@/lib/analytics";
import type { Flag } from "@/lib/monitoring";
import { shortReason, statusOf } from "@/lib/plain";
import { fmt } from "@/lib/stats";
import { C, ChartBox, axisProps, fmtTooltip } from "../charts";
import { Card, DataGate, EmptyState, StatCard, cx } from "../ui";

export function DashboardView() {
  return (
    <>
      <div className="mb-6 rounded-2xl bg-navy-900 px-6 py-7 text-white shadow-sm">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Rehabilitation Progress Analytics</h1>
        <p className="mt-2 max-w-2xl text-navy-100">
          An interactive demonstration of movement-performance monitoring, longitudinal analytics, and predictive modeling.
        </p>
        <div className="mt-5 flex flex-wrap gap-2 text-sm">
          <Link href="/participants" className="inline-flex items-center gap-1 rounded-lg bg-teal-500 px-3 py-2 font-medium text-navy-950 hover:bg-teal-400">
            Browse participants <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
          <Link href="/data" className="rounded-lg bg-white/10 px-3 py-2 hover:bg-white/20">
            Try your own CSV
          </Link>
        </div>
      </div>
      <DataGate>
        <Overview />
      </DataGate>
    </>
  );
}

export function ExerciseChips() {
  const { filters, setFilters, exerciseTypes } = useData();
  const options = ["all", ...exerciseTypes];
  return (
    <div className="mb-6 flex flex-wrap gap-2" role="group" aria-label="Filter by exercise type">
      {options.map((x) => {
        const active = filters.exercise === x;
        return (
          <button
            key={x}
            type="button"
            aria-pressed={active}
            onClick={() => setFilters({ ...filters, exercise: x })}
            className={cx(
              "rounded-full px-3 py-1.5 text-sm font-medium ring-1 ring-inset transition-colors",
              active ? "bg-navy-800 text-white ring-navy-800" : "bg-white text-slate-600 ring-slate-300 hover:bg-slate-50",
            )}
          >
            {x === "all" ? "All exercises" : x}
          </button>
        );
      })}
    </div>
  );
}

function Overview() {
  const { sessions, overview, flags, setSelectedParticipant } = useData();
  const router = useRouter();
  const weekly = useMemo(() => weeklySeries(sessions), [sessions]);
  const byExercise = useMemo(() => exerciseBreakdown(sessions), [sessions]);

  const attention = useMemo(() => {
    const by = new Map<string, Flag[]>();
    for (const f of flags) by.set(f.participantId, [...(by.get(f.participantId) ?? []), f]);
    return [...by.entries()]
      .filter(([, l]) => statusOf(l) === "attention")
      .map(([id, l]) => ({ id, flag: l.find((f) => f.level === "review")!, more: l.filter((f) => f.level === "review").length - 1 }))
      .sort((a, b) => a.id.localeCompare(b.id));
  }, [flags]);

  if (!overview) return null;

  return (
    <>
      <ExerciseChips />
      {sessions.length === 0 ? (
        <EmptyState title="No sessions for this exercise" />
      ) : (
        <>
          <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Participants" value={overview.participants} icon={<Users className="h-4 w-4" />} />
            <StatCard label="Sessions" value={overview.sessions} icon={<CalendarCheck className="h-4 w-4" />} />
            <StatCard label="Avg. completion" value={fmt(overview.avgCompletion, 1, "%")} icon={<Gauge className="h-4 w-4" />} hint="of each movement completed" />
            <StatCard label="Need attention" value={attention.length} icon={<AlertCircle className="h-4 w-4" />} hint="participants with an alert" />
          </div>

          <div className="mb-6 grid gap-6 lg:grid-cols-5">
            <Card className="lg:col-span-3" title="Average completion, week by week" description="How much of each movement participants completed, on average.">
              <ChartBox label="Area chart of weekly average movement completion" height={260}>
                <AreaChart data={weekly} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="fillTeal" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={C.teal} stopOpacity={0.25} />
                      <stop offset="100%" stopColor={C.teal} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke={C.grid} vertical={false} />
                  <XAxis dataKey="week" {...axisProps} tickFormatter={(v: string) => v.slice(5)} />
                  <YAxis {...axisProps} domain={[40, 100]} />
                  <Tooltip formatter={(v) => [`${fmtTooltip(v)}%`, "Completion"]} labelFormatter={(l) => `Week of ${l}`} />
                  <Area type="monotone" dataKey="completion" stroke={C.teal} strokeWidth={2.5} fill="url(#fillTeal)" connectNulls isAnimationActive={false} />
                </AreaChart>
              </ChartBox>
            </Card>

            <Card className="lg:col-span-2" title="Needs attention" description="Recent sessions dropped or changed noticeably compared with the person's own history.">
              {attention.length === 0 ? (
                <p className="text-sm text-slate-600">Nobody needs attention right now.</p>
              ) : (
                <ul className="-mx-2 max-h-[260px] space-y-1 overflow-y-auto">
                  {attention.map((a) => (
                    <li key={a.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedParticipant(a.id);
                          router.push("/progress");
                        }}
                        className="flex w-full items-start gap-3 rounded-lg px-2 py-2 text-left hover:bg-amber-50"
                      >
                        <span className="mt-0.5 rounded-md bg-amber-100 px-1.5 py-0.5 font-mono text-xs font-semibold text-amber-900">{a.id}</span>
                        <span className="min-w-0 text-sm text-slate-700">
                          {shortReason(a.flag)}
                          {a.more > 0 && <span className="text-slate-400"> · +{a.more} more</span>}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <Card title="By exercise" description="Average completion for each exercise.">
            <ChartBox label="Bar chart of average completion by exercise" height={Math.max(160, byExercise.length * 44)}>
              <BarChart data={byExercise} layout="vertical" margin={{ top: 0, right: 30, left: 20, bottom: 0 }}>
                <CartesianGrid stroke={C.grid} horizontal={false} />
                <XAxis type="number" {...axisProps} domain={[0, 100]} />
                <YAxis type="category" dataKey="exercise" {...axisProps} width={120} interval={0} />
                <Tooltip
                  formatter={(v, _n, p) => [`${fmtTooltip(v)}% (${(p?.payload as { sessions?: number })?.sessions ?? 0} sessions)`, "Avg. completion"]}
                />
                <Bar dataKey="completion" fill={C.navy} radius={[0, 6, 6, 0]} barSize={22} isAnimationActive={false} />
              </BarChart>
            </ChartBox>
          </Card>
        </>
      )}
    </>
  );
}
