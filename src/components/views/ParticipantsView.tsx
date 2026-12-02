"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ArrowRight, Download, Search } from "lucide-react";
import { useData } from "@/context/DataContext";
import { TREND_LABELS, type ParticipantSummary } from "@/lib/analytics";
import { downloadCsv } from "@/lib/export";
import { participantFlagStatus } from "@/lib/monitoring";
import { fmt, fmtSigned } from "@/lib/stats";
import { FilterBar } from "../FilterBar";
import { Badge, Button, Card, DataGate, EmptyState, PageHeader, SortHeader, TrendBadge, inputClass } from "../ui";

type SortKey = "participantId" | "exercise" | "sessions" | "latestDate" | "latestCompletion" | "latestRom" | "latestConsistency" | "slope" | "status";
const STATUS_ORDER = { review: 0, observe: 1, none: 2 } as const;

export function ParticipantsView() {
  return (
    <>
      <PageHeader
        title="Participant monitoring"
        subtitle="One row per fictional participant, calculated from the sessions that match the filters. Select a row to open the individual progress analysis."
      />
      <DataGate>
        <FilterBar showParticipant={false} />
        <ParticipantTable />
      </DataGate>
    </>
  );
}

function ParticipantTable() {
  const { summaries, flags, setSelectedParticipant } = useData();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "participantId", dir: "asc" });

  const statusById = useMemo(() => {
    const m = new Map<string, "review" | "observe" | "none">();
    for (const s of summaries) m.set(s.participantId, participantFlagStatus(flags.filter((f) => f.participantId === s.participantId)));
    return m;
  }, [summaries, flags]);

  const rows = useMemo(() => {
    const q = query.trim().toUpperCase();
    const filtered = summaries.filter((s) => !q || s.participantId.includes(q) || s.exerciseTypes.join(" ").toUpperCase().includes(q));
    const val = (s: ParticipantSummary): string | number => {
      switch (sort.key) {
        case "participantId":
          return s.participantId;
        case "exercise":
          return s.exerciseTypes.join(", ");
        case "sessions":
          return s.sessions;
        case "latestDate":
          return s.latestDate;
        case "latestCompletion":
          return s.latestCompletion ?? -Infinity;
        case "latestRom":
          return s.latestRom ?? -Infinity;
        case "latestConsistency":
          return s.latestConsistency ?? -Infinity;
        case "slope":
          return s.completionTrend.fit?.slope ?? -Infinity;
        case "status":
          return STATUS_ORDER[statusById.get(s.participantId) ?? "none"];
      }
    };
    return [...filtered].sort((a, b) => {
      const va = val(a);
      const vb = val(b);
      const c = va < vb ? -1 : va > vb ? 1 : 0;
      return sort.dir === "asc" ? c : -c;
    });
  }, [summaries, query, sort, statusById]);

  const onSort = (key: SortKey) => setSort((s) => ({ key, dir: s.key === key && s.dir === "asc" ? "desc" : "asc" }));
  const open = (id: string) => {
    setSelectedParticipant(id);
    router.push("/analysis");
  };

  return (
    <Card
      title={`Participants (${rows.length})`}
      description="Latest values are from each participant's most recent session in the selection. Trend = OLS slope of completion vs session number."
      actions={
        <Button
          onClick={() =>
            downloadCsv(
              "participants.csv",
              rows.map((s) => ({
                participant_id: s.participantId,
                exercise_types: s.exerciseTypes.join("; "),
                sessions: s.sessions,
                latest_session_date: s.latestDate,
                latest_completion_pct: s.latestCompletion,
                latest_rom_deg: s.latestRom,
                latest_consistency: s.latestConsistency,
                completion_slope_per_session: s.completionTrend.fit?.slope ?? null,
                progress_trend: TREND_LABELS[s.completionTrend.direction],
                monitoring_status: statusById.get(s.participantId),
              })),
            )
          }
        >
          <Download className="h-4 w-4" aria-hidden /> Export table
        </Button>
      }
    >
      <div className="relative mb-4 max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" aria-hidden />
        <label htmlFor="p-search" className="sr-only">
          Search participants
        </label>
        <input
          id="p-search"
          type="search"
          placeholder="Search participant ID or exercise…"
          className={`${inputClass} pl-9`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {rows.length === 0 ? (
        <EmptyState title="No participants match">Try a different search term or reset the filters.</EmptyState>
      ) : (
        <div className="relative -mx-5 overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="border-y border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <SortHeader label="Participant" k="participantId" sort={sort} onSort={onSort} />
                <SortHeader label="Exercise" k="exercise" sort={sort} onSort={onSort} />
                <SortHeader label="Sessions" k="sessions" sort={sort} onSort={onSort} align="right" />
                <SortHeader label="Latest session" k="latestDate" sort={sort} onSort={onSort} />
                <SortHeader label="Completion %" k="latestCompletion" sort={sort} onSort={onSort} align="right" />
                <SortHeader label="ROM °" k="latestRom" sort={sort} onSort={onSort} align="right" />
                <SortHeader label="Consistency" k="latestConsistency" sort={sort} onSort={onSort} align="right" />
                <SortHeader label="Slope / session" k="slope" sort={sort} onSort={onSort} align="right" />
                <th scope="col" className="px-3 py-2 font-medium">
                  Progress trend
                </th>
                <SortHeader label="Monitoring" k="status" sort={sort} onSort={onSort} />
                <th scope="col" className="px-3 py-2">
                  <span className="sr-only">Open</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((s) => {
                const st = statusById.get(s.participantId);
                return (
                  <tr key={s.participantId} className="cursor-pointer hover:bg-teal-50/40" onClick={() => open(s.participantId)}>
                    <td className="px-3 py-2 font-mono font-medium text-navy-900">{s.participantId}</td>
                    <td className="px-3 py-2 text-slate-600">{s.exerciseTypes.join(", ")}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{s.sessions}</td>
                    <td className="px-3 py-2 tabular-nums text-slate-600">{s.latestDate}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{fmt(s.latestCompletion)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{fmt(s.latestRom)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{fmt(s.latestConsistency)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{fmtSigned(s.completionTrend.fit?.slope, 2)}</td>
                    <td className="px-3 py-2">
                      <TrendBadge direction={s.completionTrend.direction} />
                    </td>
                    <td className="px-3 py-2">
                      {st === "review" ? (
                        <Badge tone="amber">Review suggested</Badge>
                      ) : st === "observe" ? (
                        <Badge tone="blue">Observation</Badge>
                      ) : (
                        <Badge tone="slate">No flags</Badge>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          open(s.participantId);
                        }}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-teal-700 hover:bg-teal-50"
                        aria-label={`Open analysis for ${s.participantId}`}
                      >
                        Analyse <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
