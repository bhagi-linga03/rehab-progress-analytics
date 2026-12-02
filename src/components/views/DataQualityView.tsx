"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, X } from "lucide-react";
import { useData } from "@/context/DataContext";
import { downloadCsv } from "@/lib/export";
import { ISSUE_TYPE_LABELS, LARGE_CHANGE_RULES, QUALITY_WEIGHTS, type IssueType, type QualityIssue, type Severity } from "@/lib/ingest";
import { FIELD_BY_KEY, SESSION_COLUMNS } from "@/lib/schema";
import { Badge, Button, Card, DataGate, EmptyState, Field, PageHeader, StatCard, cx, inputClass } from "../ui";

const PAGE = 25;
const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

export function DataQualityView() {
  return (
    <>
      <PageHeader
        title="Data quality monitoring"
        subtitle="Record-level checks run on the raw file before any analysis. Every issue states how it was handled, so analytic results can be traced back to the source rows."
      />
      <DataGate>
        <DataQualityBody />
      </DataGate>
    </>
  );
}

function SeverityBadge({ s }: { s: Severity }) {
  return s === "error" ? <Badge tone="rose">Error</Badge> : s === "warning" ? <Badge tone="amber">Warning</Badge> : <Badge tone="slate">Info</Badge>;
}

function DataQualityBody() {
  const { dataset } = useData();
  const [type, setType] = useState<"all" | IssueType>("all");
  const [severity, setSeverity] = useState<"all" | Severity>("all");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [inspect, setInspect] = useState<QualityIssue | null>(null);

  const issues = useMemo(() => dataset?.issues ?? [], [dataset]);
  useEffect(() => {
    if (!inspect) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setInspect(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [inspect]);
  const typeCounts = useMemo(() => {
    const m = new Map<IssueType, number>();
    for (const i of issues) m.set(i.type, (m.get(i.type) ?? 0) + 1);
    return m;
  }, [issues]);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return issues.filter(
      (i) =>
        (type === "all" || i.type === type) &&
        (severity === "all" || i.severity === severity) &&
        (!q || i.sessionId.toLowerCase().includes(q) || i.participantId.toLowerCase().includes(q) || i.message.toLowerCase().includes(q)),
    );
  }, [issues, type, severity, query]);

  if (!dataset) return null;
  const { score } = dataset;
  const c = score.counts;
  const rows = [
    { name: "Completeness", w: QUALITY_WEIGHTS.completeness, v: score.completeness, f: `1 − ${c.missingCells} missing cells / ${c.cells} expected cells` },
    { name: "Validity", w: QUALITY_WEIGHTS.validity, v: score.validity, f: `1 − ${c.invalidCells} invalid cells / ${c.checkedCells} checked non-empty cells` },
    { name: "Uniqueness", w: QUALITY_WEIGHTS.uniqueness, v: score.uniqueness, f: `1 − ${c.duplicateRows} duplicate rows / ${c.rows} rows` },
    {
      name: "Consistency",
      w: QUALITY_WEIGHTS.consistency,
      v: score.consistency,
      f: `1 − ${c.inconsistentRows} rows with ID inconsistencies or large changes / ${c.rows} rows`,
    },
  ];
  const raw = inspect ? dataset.rawRows[inspect.rowNumber - 1] : null;

  return (
    <>
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Data-quality score" value={`${score.overall.toFixed(1)} / 100`} hint="weighted, see calculation" tag="calculated" />
        <StatCard label="Rows in source file" value={c.rows} hint={dataset.name} />
        <StatCard label="Rows analysed" value={dataset.sessions.length} hint={`${dataset.excludedRows.length} excluded`} />
        <StatCard label="Issues found" value={issues.length} hint={`${issues.filter((i) => i.severity === "error").length} errors`} />
      </div>

      <div className="mb-6 grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3" title="Score calculation" tag="calculated">
          <div className="relative -mx-5 overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="border-y border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-medium">Component</th>
                  <th className="px-3 py-2 font-medium">Calculation</th>
                  <th className="px-3 py-2 text-right font-medium">Value</th>
                  <th className="px-3 py-2 text-right font-medium">Weight</th>
                  <th className="px-3 py-2 text-right font-medium">Contribution</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.name}>
                    <td className="px-3 py-2 font-medium text-slate-800">{r.name}</td>
                    <td className="px-3 py-2 text-xs text-slate-600">{r.f}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{pct(r.v)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.w}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{(r.w * r.v * 100).toFixed(2)}</td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-semibold">
                  <td className="px-3 py-2" colSpan={4}>
                    Overall score = 100 × Σ weight × component
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{score.overall.toFixed(2)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-slate-500">
            Weights are a documented design choice for this demo. Large-change limits: completion ±{LARGE_CHANGE_RULES.completionPoints} points, consistency ±
            {LARGE_CHANGE_RULES.consistencyPoints} points, range of motion ±{LARGE_CHANGE_RULES.romShareOfRange * 100}% of the exercise&apos;s documented range
            between consecutive sessions.
          </p>
        </Card>
        <Card className="lg:col-span-2" title="Issues by type">
          <ul className="space-y-1.5 text-sm">
            {(Object.keys(ISSUE_TYPE_LABELS) as IssueType[]).map((t) => (
              <li key={t}>
                <button
                  type="button"
                  onClick={() => {
                    setType(type === t ? "all" : t);
                    setLimit(PAGE);
                  }}
                  className={cx("flex w-full justify-between rounded-md px-2 py-1 text-left hover:bg-slate-50", type === t && "bg-teal-50 ring-1 ring-teal-200")}
                  aria-pressed={type === t}
                >
                  <span className="text-slate-700">{ISSUE_TYPE_LABELS[t]}</span>
                  <span className="tabular-nums font-medium">{typeCounts.get(t) ?? 0}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-slate-500">Click a type to filter the issue list.</p>
          {dataset.structureWarnings.length > 0 && (
            <div className="mt-3 text-xs text-amber-800">
              {dataset.structureWarnings.map((w) => (
                <p key={w}>{w}</p>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card
        title={`Issue log (${visible.length})`}
        actions={
          <Button
            disabled={!visible.length}
            onClick={() =>
              downloadCsv(
                "data_quality_issues.csv",
                visible.map((i) => ({
                  row: i.rowNumber,
                  session_id: i.sessionId,
                  participant_id: i.participantId,
                  type: ISSUE_TYPE_LABELS[i.type],
                  severity: i.severity,
                  field: i.field ?? "",
                  value: i.value ?? "",
                  message: i.message,
                  handling: i.handling,
                })),
              )
            }
          >
            <Download className="h-4 w-4" aria-hidden /> Export issues
          </Button>
        }
      >
        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          <Field label="Issue type" htmlFor="dq-type">
            <select id="dq-type" className={inputClass} value={type} onChange={(e) => (setType(e.target.value as typeof type), setLimit(PAGE))}>
              <option value="all">All types</option>
              {(Object.keys(ISSUE_TYPE_LABELS) as IssueType[]).map((t) => (
                <option key={t} value={t}>
                  {ISSUE_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Severity" htmlFor="dq-sev">
            <select id="dq-sev" className={inputClass} value={severity} onChange={(e) => (setSeverity(e.target.value as typeof severity), setLimit(PAGE))}>
              <option value="all">All severities</option>
              <option value="error">Error</option>
              <option value="warning">Warning</option>
              <option value="info">Info</option>
            </select>
          </Field>
          <Field label="Search" htmlFor="dq-q">
            <input id="dq-q" type="search" className={inputClass} placeholder="Session, participant or text…" value={query} onChange={(e) => setQuery(e.target.value)} />
          </Field>
        </div>
        {visible.length === 0 ? (
          <EmptyState title="No issues match">{issues.length === 0 ? "This dataset passed every check." : "Change the filters above."}</EmptyState>
        ) : (
          <>
            <div className="relative -mx-5 overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="border-y border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-2 font-medium">Row</th>
                    <th className="px-3 py-2 font-medium">Session</th>
                    <th className="px-3 py-2 font-medium">Type</th>
                    <th className="px-3 py-2 font-medium">Severity</th>
                    <th className="px-3 py-2 font-medium">Description</th>
                    <th className="px-3 py-2 font-medium">Handling</th>
                    <th className="px-3 py-2">
                      <span className="sr-only">Inspect</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visible.slice(0, limit).map((i) => (
                    <tr key={i.id} className={cx(inspect?.id === i.id && "bg-teal-50/60")}>
                      <td className="px-3 py-2 tabular-nums text-slate-500">{i.rowNumber}</td>
                      <td className="px-3 py-2 font-mono text-xs">{i.sessionId}</td>
                      <td className="whitespace-nowrap px-3 py-2">{ISSUE_TYPE_LABELS[i.type]}</td>
                      <td className="px-3 py-2">
                        <SeverityBadge s={i.severity} />
                      </td>
                      <td className="min-w-[16rem] px-3 py-2 text-slate-700">{i.message}</td>
                      <td className="min-w-[12rem] px-3 py-2 text-xs text-slate-500">{i.handling}</td>
                      <td className="px-3 py-2">
                        <button type="button" className="text-xs font-medium text-teal-700 hover:underline" onClick={() => setInspect(i)}>
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {visible.length > limit && (
              <div className="mt-3 text-center">
                <Button onClick={() => setLimit(limit + PAGE)}>Show more ({visible.length - limit} remaining)</Button>
              </div>
            )}
          </>
        )}
      </Card>

      {inspect && raw && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-navy-950/40 p-4 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="inspect-title" onClick={() => setInspect(null)}>
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <h2 id="inspect-title" className="text-base font-semibold text-navy-900">
                  Source row {inspect.rowNumber}: {inspect.sessionId}
                </h2>
                <p className="mt-1 text-sm text-slate-700">{inspect.message}</p>
                <p className="text-xs text-slate-500">Handling: {inspect.handling}</p>
              </div>
              <button type="button" onClick={() => setInspect(null)} className="rounded-md p-1 text-slate-500 hover:bg-slate-100" aria-label="Close" autoFocus>
                <X className="h-5 w-5" />
              </button>
            </div>
            <table className="w-full text-sm">
              <tbody className="divide-y divide-slate-100">
                {SESSION_COLUMNS.map((col) => {
                  const rowIssues = issues.filter((i) => i.rowNumber === inspect.rowNumber && i.field === col);
                  return (
                    <tr key={col} className={cx(rowIssues.length > 0 && "bg-amber-50")}>
                      <th scope="row" className="w-1/3 px-2 py-1.5 text-left font-medium text-slate-600">
                        {FIELD_BY_KEY[col].label}
                        <span className="block font-mono text-[11px] font-normal text-slate-400">{col}</span>
                      </th>
                      <td className="px-2 py-1.5 font-mono text-xs">{raw[col]?.length ? raw[col] : <span className="text-rose-600">(empty)</span>}</td>
                      <td className="px-2 py-1.5 text-xs text-amber-800">{rowIssues.map((i) => ISSUE_TYPE_LABELS[i.type]).join(", ")}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="mt-3 text-xs text-slate-500">Values shown exactly as they appear in the source file.</p>
          </div>
        </div>
      )}
    </>
  );
}
