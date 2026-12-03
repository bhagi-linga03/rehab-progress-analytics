"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { useData } from "@/context/DataContext";
import { groupByParticipant } from "@/lib/analytics";
import { STATUS_TEXT, type Status, TREND_TEXT, statusOf } from "@/lib/plain";
import { fmt, fmtSigned } from "@/lib/stats";
import { C } from "../charts";
import { Sparkline } from "../Sparkline";
import { DataGate, EmptyState, PageHeader, cx, inputClass } from "../ui";
import { ExerciseChips } from "./DashboardView";

type SortKey = "id" | "attention" | "latest" | "change";
const STATUS_ORDER: Record<Status, number> = { attention: 0, clear: 1 };
const STATUS_STYLE: Record<Status, string> = {
  attention: "bg-amber-100 text-amber-900",
  clear: "bg-slate-100 text-slate-600",
};

export function ParticipantsView() {
  return (
    <>
      <PageHeader title="Participants" subtitle="Each card shows one fictional participant's movement completion over time. Click a card to see their progress." />
      <DataGate>
        <ExerciseChips />
        <Grid />
      </DataGate>
    </>
  );
}

function Grid() {
  const { sessions, summaries, flags, setSelectedParticipant } = useData();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("attention");

  const cards = useMemo(() => {
    const groups = groupByParticipant(sessions);
    const q = query.trim().toUpperCase();
    return summaries
      .filter((s) => !q || s.participantId.includes(q))
      .map((s) => {
        const status = statusOf(flags.filter((f) => f.participantId === s.participantId));
        const change = s.recentCompletion !== null && s.baselineCompletion !== null ? s.recentCompletion - s.baselineCompletion : null;
        return { s, status, change, values: (groups.get(s.participantId) ?? []).map((x) => x.completion) };
      })
      .sort((a, b) => {
        if (sort === "attention") return STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.s.participantId.localeCompare(b.s.participantId);
        if (sort === "latest") return (b.s.latestCompletion ?? -1) - (a.s.latestCompletion ?? -1);
        if (sort === "change") return (b.change ?? -999) - (a.change ?? -999);
        return a.s.participantId.localeCompare(b.s.participantId);
      });
  }, [sessions, summaries, flags, query, sort]);

  return (
    <>
      <div className="mb-5 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" aria-hidden />
          <label htmlFor="p-search" className="sr-only">
            Search participants
          </label>
          <input id="p-search" type="search" placeholder="Search ID, e.g. RP-012" className={`${inputClass} pl-9`} value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <label htmlFor="p-sort" className="sr-only">
          Sort participants
        </label>
        <select id="p-sort" className={`${inputClass} sm:w-56`} value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
          <option value="attention">Sort: needs attention first</option>
          <option value="latest">Sort: highest latest score</option>
          <option value="change">Sort: biggest improvement</option>
          <option value="id">Sort: participant ID</option>
        </select>
      </div>

      {cards.length === 0 ? (
        <EmptyState title="No participants match" />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {cards.map(({ s, status, change, values }) => {
            const trend = TREND_TEXT[s.completionTrend.direction];
            return (
              <li key={s.participantId}>
                <button
                  type="button"
                  aria-label={`Open progress for ${s.participantId}`}
                  onClick={() => {
                    setSelectedParticipant(s.participantId);
                    router.push("/progress");
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-teal-400 hover:shadow-md focus-visible:outline-2 focus-visible:outline-teal-600"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono font-semibold text-navy-900">{s.participantId}</p>
                      <p className="text-xs text-slate-500">
                        {s.exerciseTypes.join(", ")} · {s.sessions} sessions
                      </p>
                    </div>
                    <span className={cx("whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium", STATUS_STYLE[status])}>{STATUS_TEXT[status]}</span>
                  </div>
                  <div className="my-2">
                    <Sparkline values={values} color={trend.tone === "down" ? C.amber : C.teal} />
                  </div>
                  <div className="flex items-end justify-between">
                    <div>
                      <p className="text-2xl font-semibold tabular-nums text-navy-900">{fmt(s.latestCompletion, 0, "%")}</p>
                      <p className="text-xs text-slate-500">latest completion</p>
                    </div>
                    <div className="text-right">
                      <p
                        className={cx(
                          "text-sm font-medium",
                          trend.tone === "up" ? "text-teal-700" : trend.tone === "down" ? "text-amber-700" : "text-slate-500",
                        )}
                      >
                        {trend.arrow} {trend.label}
                      </p>
                      <p className="text-xs text-slate-500">{fmtSigned(change, 0)} pts since start</p>
                    </div>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
