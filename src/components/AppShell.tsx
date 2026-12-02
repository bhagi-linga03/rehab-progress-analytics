"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Activity, Database, ShieldAlert } from "lucide-react";
import { useData } from "@/context/DataContext";
import { cx } from "./ui";

export const NAV = [
  { href: "/", label: "Dashboard" },
  { href: "/participants", label: "Participants" },
  { href: "/analysis", label: "Participant Analysis" },
  { href: "/predictive", label: "Predictive Analytics" },
  { href: "/monitoring", label: "Trend Monitoring" },
  { href: "/data-quality", label: "Data Quality" },
  { href: "/data", label: "Data & Upload" },
  { href: "/methodology", label: "Methodology" },
];

export const DISCLAIMER =
  "Demonstration application. All patient records and measurements are synthetic and do not represent real individuals, clinical trials, or validated clinical outcomes.";

function DatasetSwitch() {
  const { active, uploaded, setActive, dataset } = useData();
  return (
    <div className="flex items-center gap-2 text-xs">
      <Database className="h-4 w-4 text-teal-300" aria-hidden />
      <label htmlFor="dataset-switch" className="sr-only">
        Active dataset
      </label>
      <select
        id="dataset-switch"
        value={active}
        onChange={(e) => setActive(e.target.value as "sample" | "upload")}
        className="max-w-[14rem] rounded-md border border-navy-700 bg-navy-900 px-2 py-1 text-xs text-white focus:outline-none focus:ring-2 focus:ring-teal-400"
      >
        <option value="sample">Synthetic sample data</option>
        <option value="upload" disabled={!uploaded}>
          {uploaded ? `Uploaded: ${uploaded.name}` : "Uploaded data (none yet)"}
        </option>
      </select>
      {dataset && <span className="hidden text-navy-200 lg:inline">{dataset.sessions.length} analysed records</span>}
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <div className="flex min-h-screen flex-col">
      <header className="bg-navy-950 text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-500/15 text-teal-300">
              <Activity className="h-5 w-5" aria-hidden />
            </span>
            <span>Rehabilitation Progress Analytics</span>
          </Link>
          <DatasetSwitch />
        </div>
        <nav aria-label="Main" className="border-t border-white/10">
          <ul className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-2 sm:px-4">
            {NAV.map((n) => {
              const active = n.href === "/" ? pathname === "/" : pathname.startsWith(n.href);
              return (
                <li key={n.href}>
                  <Link
                    href={n.href}
                    aria-current={active ? "page" : undefined}
                    className={cx(
                      "block whitespace-nowrap border-b-2 px-3 py-2.5 text-sm transition-colors",
                      active ? "border-teal-400 text-white" : "border-transparent text-navy-200 hover:text-white",
                    )}
                  >
                    {n.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </header>
      <div className="border-b border-amber-200 bg-amber-50">
        <p className="mx-auto flex max-w-7xl items-start gap-2 px-4 py-2 text-xs text-amber-900 sm:px-6 sm:text-sm">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>
            <strong>{DISCLAIMER}</strong> Not a diagnostic or treatment tool.
          </span>
        </p>
      </div>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">{children}</main>
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-4 text-xs text-slate-500 sm:px-6">
          Independent technical demonstration. Not affiliated with, endorsed by, or using data from any company. All processing runs in your browser; uploaded
          files are never transmitted.
        </div>
      </footer>
    </div>
  );
}
