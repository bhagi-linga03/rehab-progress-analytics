"use client";

import { useRef, useState, type DragEvent } from "react";
import { CheckCircle2, Download, FileUp, ShieldCheck, Trash2, XCircle } from "lucide-react";
import { SAMPLE_CSV_PATH, useData } from "@/context/DataContext";
import { type Dataset, ISSUE_TYPE_LABELS, type IssueType, MAX_FILE_BYTES, buildDataset } from "@/lib/ingest";
import { SESSION_COLUMNS } from "@/lib/schema";
import { Button, Card, Notice, PageHeader, cx } from "../ui";

interface Pending {
  fileName: string;
  errors: string[];
  dataset: Dataset | null;
}

export function DataView() {
  const { sample, uploaded, active, setActive, setUploaded, dataset } = useData();
  const [pending, setPending] = useState<Pending | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  async function handleFile(file: File) {
    const fail = (msg: string) => setPending({ fileName: file.name, errors: [msg], dataset: null });
    try {
      if (!/\.csv$/i.test(file.name)) return fail("This isn't a CSV file. In Excel or Numbers use File → Save As / Export → CSV.");
      if (file.size > MAX_FILE_BYTES) return fail("The file is larger than 5 MB.");
      const text = await file.text();
      if (text.includes("\u0000")) return fail("This looks like an Excel file renamed to .csv. Please export it as CSV.");
      const { dataset: ds, structure } = buildDataset(text, file.name, "upload", new Date().toISOString());
      setPending({ fileName: file.name, errors: structure.errors, dataset: ds });
    } catch (e) {
      fail(`Could not read the file: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) void handleFile(f);
  };

  return (
    <>
      <PageHeader title="Upload data" subtitle="Try the dashboard with your own file. It is read inside your browser and never sent anywhere." />

      <div className="mb-6 grid gap-6 lg:grid-cols-3">
        <Card title="1. Get a file">
          <p className="mb-3 text-sm text-slate-600">Download the sample, change some numbers in Excel or Numbers, save it as CSV, and upload it.</p>
          <a
            href={SAMPLE_CSV_PATH}
            download="sample_sessions.csv"
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-teal-600 px-3 py-2 text-sm font-medium text-white hover:bg-teal-700"
          >
            <Download className="h-4 w-4" aria-hidden /> Download sample CSV
          </a>
          <p className="mt-4 text-xs font-medium text-slate-500">Your file needs these 13 columns:</p>
          <div className="mt-2 flex flex-wrap gap-1">
            {SESSION_COLUMNS.map((c) => (
              <code key={c} className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700">
                {c}
              </code>
            ))}
          </div>
          <p className="mt-2 text-xs text-slate-500">Dates as YYYY-MM-DD, for example 2026-03-15.</p>
        </Card>

        <Card title="2. Upload it" className="lg:col-span-2">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={cx("flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 text-center", dragging ? "border-teal-500 bg-teal-50" : "border-slate-300")}
          >
            <FileUp className="mb-2 h-8 w-8 text-slate-400" aria-hidden />
            <p className="text-sm text-slate-700">Drag a .csv file here, or</p>
            <input
              ref={inputRef}
              id="csv-file"
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleFile(f);
              }}
            />
            <label htmlFor="csv-file" className="mt-2 cursor-pointer rounded-lg bg-navy-800 px-4 py-2 text-sm font-medium text-white hover:bg-navy-900">
              Choose file
            </label>
          </div>

          {pending && (
            <div className="mt-4" aria-live="polite">
              {pending.errors.length > 0 || !pending.dataset ? (
                <Notice tone="warning" title={`Can't use "${pending.fileName}"`}>
                  <ul className="list-disc pl-5">
                    {pending.errors.map((e) => (
                      <li key={e}>{e}</li>
                    ))}
                  </ul>
                </Notice>
              ) : (
                <div className="rounded-lg border border-teal-200 bg-teal-50 p-4">
                  <p className="flex items-center gap-2 font-medium text-teal-900">
                    <CheckCircle2 className="h-5 w-5" aria-hidden /> &ldquo;{pending.fileName}&rdquo; looks good
                  </p>
                  <p className="mt-1 text-sm text-teal-900">
                    {pending.dataset.rawRows.length} rows · {new Set(pending.dataset.sessions.map((s) => s.participantId)).size} participants ·{" "}
                    {pending.dataset.issues.filter((i) => i.severity !== "info").length} small problems found (see the data check below once loaded)
                  </p>
                  <div className="mt-3 flex gap-2">
                    <Button
                      variant="primary"
                      onClick={() => {
                        setUploaded(pending.dataset);
                        setPending(null);
                      }}
                    >
                      Use this file
                    </Button>
                    <Button variant="ghost" onClick={() => setPending(null)}>
                      Cancel
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4 text-sm">
            <span className="text-slate-500">Showing:</span>
            {(["sample", "upload"] as const).map((k) => (
              <button
                key={k}
                type="button"
                disabled={k === "upload" ? !uploaded : !sample}
                aria-pressed={active === k}
                onClick={() => setActive(k)}
                className={cx(
                  "rounded-full px-3 py-1 font-medium ring-1 ring-inset disabled:cursor-not-allowed disabled:opacity-40",
                  active === k ? "bg-navy-800 text-white ring-navy-800" : "bg-white text-slate-600 ring-slate-300 hover:bg-slate-50",
                )}
              >
                {k === "sample" ? "Sample data" : uploaded ? `My file (${uploaded.name})` : "My file"}
              </button>
            ))}
            {uploaded && (
              <Button variant="ghost" onClick={() => setUploaded(null)}>
                <Trash2 className="h-4 w-4" aria-hidden /> Remove my file
              </Button>
            )}
          </div>
        </Card>
      </div>

      {dataset && <DataCheck dataset={dataset} />}
    </>
  );
}

function DataCheck({ dataset }: { dataset: Dataset }) {
  const problems = dataset.issues.filter((i) => i.severity !== "info");
  const counts = new Map<IssueType, number>();
  for (const i of problems) counts.set(i.type, (counts.get(i.type) ?? 0) + 1);
  const score = dataset.score.overall;
  return (
    <Card title="Data check" description={`Automatic check of "${dataset.name}" before anything is calculated.`}>
      <div className="grid gap-6 md:grid-cols-3">
        <div className="flex items-center gap-4">
          <div className={cx("flex h-20 w-20 items-center justify-center rounded-full text-2xl font-semibold", score >= 95 ? "bg-teal-50 text-teal-700" : "bg-amber-50 text-amber-700")}>
            {score.toFixed(0)}
          </div>
          <div className="text-sm">
            <p className="font-medium text-slate-800">Quality score / 100</p>
            <p className="text-slate-500">
              {dataset.sessions.length} of {dataset.rawRows.length} rows used
            </p>
          </div>
        </div>
        <div className="md:col-span-2">
          {problems.length === 0 ? (
            <p className="flex items-center gap-2 text-sm text-teal-800">
              <ShieldCheck className="h-5 w-5" aria-hidden /> No problems found.
            </p>
          ) : (
            <>
              <div className="mb-3 flex flex-wrap gap-2">
                {[...counts.entries()].map(([t, n]) => (
                  <span key={t} className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900 ring-1 ring-amber-200">
                    {ISSUE_TYPE_LABELS[t]}: {n}
                  </span>
                ))}
              </div>
              <ul className="space-y-1.5 text-sm">
                {problems.slice(0, 8).map((i) => (
                  <li key={i.id} className="flex gap-2">
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" aria-hidden />
                    <span className="text-slate-700">
                      <span className="font-mono text-xs text-slate-500">{i.sessionId}</span> {i.message}
                    </span>
                  </li>
                ))}
              </ul>
              {problems.length > 8 && <p className="mt-2 text-xs text-slate-500">…and {problems.length - 8} more.</p>}
              <p className="mt-3 text-xs text-slate-500">Rows that can&apos;t be placed in time (no ID or a bad date) and repeated rows are left out. Impossible values are ignored.</p>
            </>
          )}
        </div>
      </div>
    </Card>
  );
}
