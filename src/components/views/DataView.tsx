"use client";

import { useRef, useState, type DragEvent } from "react";
import { CheckCircle2, Download, FileUp, Trash2, Upload } from "lucide-react";
import { SAMPLE_CSV_PATH, useData } from "@/context/DataContext";
import { downloadText } from "@/lib/export";
import { type Dataset, MAX_FILE_BYTES, buildDataset } from "@/lib/ingest";
import { FIELD_SPECS, SESSION_COLUMNS } from "@/lib/schema";
import { Badge, Button, Card, DataTag, Notice, PageHeader, cx } from "../ui";

interface Pending {
  fileName: string;
  errors: string[];
  warnings: string[];
  dataset: Dataset | null;
  rowCount: number;
}

export function DataView() {
  const { sample, uploaded, active, setActive, setUploaded, status } = useData();
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  async function handleFile(file: File) {
    setBusy(true);
    try {
      const errors: string[] = [];
      const isCsvName = /\.csv$/i.test(file.name);
      const okType = !file.type || ["text/csv", "application/vnd.ms-excel", "text/plain", "application/csv"].includes(file.type);
      if (!isCsvName || !okType) errors.push(`"${file.name}" is not a CSV file. Please upload a .csv file (comma-separated, UTF-8).`);
      if (file.size > MAX_FILE_BYTES) errors.push(`File is ${(file.size / 1024 / 1024).toFixed(1)} MB; the limit is ${MAX_FILE_BYTES / 1024 / 1024} MB.`);
      if (file.size === 0) errors.push("The file is empty.");
      if (errors.length) {
        setPending({ fileName: file.name, errors, warnings: [], dataset: null, rowCount: 0 });
        return;
      }
      const text = await file.text();
      if (text.includes("\u0000")) {
        setPending({ fileName: file.name, errors: ["The file appears to be binary (e.g. an Excel workbook). Export it as CSV first."], warnings: [], dataset: null, rowCount: 0 });
        return;
      }
      const { dataset, structure } = buildDataset(text, file.name, "upload", new Date().toISOString());
      setPending({ fileName: file.name, errors: structure.errors, warnings: structure.warnings, dataset, rowCount: structure.rows.length });
    } catch (e) {
      setPending({ fileName: file.name, errors: [`Could not read the file: ${e instanceof Error ? e.message : String(e)}`], warnings: [], dataset: null, rowCount: 0 });
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) void handleFile(f);
  };

  const preview = pending?.dataset;
  const issueRows = new Set(preview?.issues.filter((i) => i.severity !== "info").map((i) => i.rowNumber));

  return (
    <>
      <PageHeader
        title="Data & upload"
        subtitle="Switch between the synthetic sample and your own CSV. Files are parsed and analysed entirely in this browser tab and are never uploaded to a server."
      />

      <div className="mb-6 grid gap-6 lg:grid-cols-3">
        <Card title="Active dataset" className="lg:col-span-1">
          <fieldset className="space-y-2">
            <legend className="sr-only">Choose dataset</legend>
            {[
              { key: "sample" as const, label: "Synthetic sample dataset", ds: sample, disabled: !sample },
              { key: "upload" as const, label: "Uploaded dataset", ds: uploaded, disabled: !uploaded },
            ].map((o) => (
              <label
                key={o.key}
                className={cx(
                  "flex cursor-pointer items-start gap-3 rounded-lg border p-3",
                  active === o.key ? "border-teal-500 bg-teal-50/50" : "border-slate-200",
                  o.disabled && "cursor-not-allowed opacity-60",
                )}
              >
                <input type="radio" name="dataset" className="mt-1 accent-teal-600" checked={active === o.key} disabled={o.disabled} onChange={() => setActive(o.key)} />
                <span className="text-sm">
                  <span className="font-medium text-slate-800">{o.label}</span>
                  <span className="block text-xs text-slate-500">
                    {o.ds ? `${o.ds.name} · ${o.ds.rawRows.length} rows · ${new Set(o.ds.sessions.map((s) => s.participantId)).size} participants` : o.key === "upload" ? "No file loaded yet" : status === "loading" ? "Loading…" : "Unavailable"}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
          {uploaded && (
            <Button variant="ghost" className="mt-3" onClick={() => setUploaded(null)}>
              <Trash2 className="h-4 w-4" aria-hidden /> Remove uploaded dataset
            </Button>
          )}
          <div className="mt-4 flex flex-col gap-2 border-t border-slate-100 pt-4">
            <a
              href={SAMPLE_CSV_PATH}
              download="sample_sessions.csv"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-4 w-4" aria-hidden /> Download sample CSV
            </a>
            <Button onClick={() => downloadText("rehab_sessions_template.csv", SESSION_COLUMNS.join(",") + "\n")}>
              <Download className="h-4 w-4" aria-hidden /> Download empty template
            </Button>
          </div>
        </Card>

        <Card title="Upload a CSV" className="lg:col-span-2" description="Must contain the 13 columns documented below (header names are case-insensitive). Max 5 MB / 20,000 rows.">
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
            <p className="text-sm text-slate-700">Drag and drop a .csv file here, or</p>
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
            <label
              htmlFor="csv-file"
              className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-navy-800 px-3 py-2 text-sm font-medium text-white hover:bg-navy-900 focus-within:outline-2"
            >
              <Upload className="h-4 w-4" aria-hidden /> {busy ? "Reading…" : "Choose file"}
            </label>
            <p className="mt-3 text-xs text-slate-500">Tip: download the sample CSV, edit it, and upload it to see every view recalculate.</p>
          </div>

          {pending && (
            <div className="mt-4 space-y-3" aria-live="polite">
              {pending.errors.length > 0 ? (
                <Notice tone="warning" title={`"${pending.fileName}" cannot be analysed`}>
                  <ul className="list-disc pl-5">
                    {pending.errors.map((e) => (
                      <li key={e}>{e}</li>
                    ))}
                  </ul>
                </Notice>
              ) : (
                preview && (
                  <Notice tone="info" title={`"${pending.fileName}" passed structural validation`}>
                    <p>
                      {pending.rowCount} rows · {new Set(preview.sessions.map((s) => s.participantId)).size} participants · {preview.sessions.length} rows usable for
                      analysis · {preview.issues.length} data-quality issue(s) ({preview.issues.filter((i) => i.type === "missing_value").length} missing values,{" "}
                      {preview.issues.filter((i) => i.type === "duplicate_session_id").length} duplicate records) · quality score {preview.score.overall.toFixed(1)}
                    </p>
                  </Notice>
                )
              )}
              {pending.warnings.map((w) => (
                <Notice key={w} tone="neutral">
                  {w}
                </Notice>
              ))}
              {preview && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="primary"
                    onClick={() => {
                      setUploaded(preview);
                      setPending(null);
                    }}
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden /> Analyse this dataset
                  </Button>
                  <Button variant="ghost" onClick={() => setPending(null)}>
                    Discard
                  </Button>
                </div>
              )}
            </div>
          )}
        </Card>
      </div>

      {preview && (
        <Card title={`Preview: first ${Math.min(20, preview.rawRows.length)} of ${preview.rawRows.length} rows`} description="Highlighted rows have at least one data-quality warning or error." className="mb-6" tag="human">
          <div className="relative -mx-5 overflow-x-auto">
            <table className="min-w-full text-xs">
              <thead className="border-y border-slate-200 bg-slate-50 text-left uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-2 py-2 font-medium">Row</th>
                  {SESSION_COLUMNS.map((c) => (
                    <th key={c} className="whitespace-nowrap px-2 py-2 font-mono font-medium normal-case">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {preview.rawRows.slice(0, 20).map((r, i) => (
                  <tr key={i} className={cx(issueRows.has(i + 1) && "bg-amber-50")}>
                    <td className="px-2 py-1 text-slate-400">{i + 1}</td>
                    {SESSION_COLUMNS.map((c) => (
                      <td key={c} className="whitespace-nowrap px-2 py-1">
                        {r[c]?.length ? r[c] : <span className="text-rose-500">∅</span>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Card title="Expected CSV schema" description="One row per session. Dates must be ISO YYYY-MM-DD. Ranges are measurement-validity ranges for this demo, not clinical norms.">
        <div className="relative -mx-5 overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="border-y border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2 font-medium">Column</th>
                <th className="px-3 py-2 font-medium">Type</th>
                <th className="px-3 py-2 font-medium">Valid range</th>
                <th className="px-3 py-2 font-medium">Origin</th>
                <th className="px-3 py-2 font-medium">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {FIELD_SPECS.map((f) => (
                <tr key={f.key}>
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-xs">{f.key}</td>
                  <td className="px-3 py-2 text-slate-600">{f.kind}</td>
                  <td className="whitespace-nowrap px-3 py-2 tabular-nums text-slate-600">
                    {f.min !== undefined ? `${f.min}–${f.max}${f.unit ? ` ${f.unit}` : ""}` : f.key === "completion_status" ? "Completed | Partial | Discontinued" : "—"}
                  </td>
                  <td className="px-3 py-2">
                    <Badge tone={f.origin.startsWith("Simulated") ? "blue" : "slate"}>{f.origin}</Badge>
                  </td>
                  <td className="px-3 py-2 text-slate-600">{f.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-3 flex flex-wrap gap-2 text-xs text-slate-500">
          Legend: <DataTag kind="measured" /> <DataTag kind="calculated" /> <DataTag kind="predicted" /> <DataTag kind="human" />
        </div>
      </Card>
    </>
  );
}
