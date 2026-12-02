"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { AlertTriangle, Info, Loader2 } from "lucide-react";
import { useData } from "@/context/DataContext";
import { TREND_LABELS, type TrendDirection } from "@/lib/analytics";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-navy-900">{title}</h1>
        {subtitle && <p className="mt-1 max-w-3xl text-sm text-slate-600">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Card({
  title,
  description,
  actions,
  children,
  className,
  tag,
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  tag?: DataKind;
}) {
  return (
    <section className={cx("min-w-0 rounded-xl border border-slate-200 bg-white p-5 shadow-sm", className)}>
      {(title || actions) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            {title && (
              <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold text-navy-900">
                {title}
                {tag && <DataTag kind={tag} />}
              </h2>
            )}
            {description && <p className="mt-0.5 text-sm text-slate-500">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  tag,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  tag?: DataKind;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
        {icon && <span className="text-teal-600">{icon}</span>}
      </div>
      <p className="mt-2 text-2xl font-semibold tabular-nums text-navy-900">{value}</p>
      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
        {tag && <DataTag kind={tag} />}
        {hint}
      </div>
    </div>
  );
}

type Tone = "teal" | "blue" | "amber" | "rose" | "slate" | "navy" | "violet";
const TONES: Record<Tone, string> = {
  teal: "bg-teal-50 text-teal-800 ring-teal-200",
  blue: "bg-blue-50 text-blue-800 ring-blue-200",
  amber: "bg-amber-50 text-amber-800 ring-amber-200",
  rose: "bg-rose-50 text-rose-800 ring-rose-200",
  slate: "bg-slate-100 text-slate-700 ring-slate-200",
  navy: "bg-navy-50 text-navy-800 ring-navy-200",
  violet: "bg-violet-50 text-violet-800 ring-violet-200",
};

export function Badge({ tone = "slate", children, title }: { tone?: Tone; children: ReactNode; title?: string }) {
  return (
    <span title={title} className={cx("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset", TONES[tone])}>
      {children}
    </span>
  );
}

/** Distinguishes simulated measurements, calculated features, model predictions and human-entered settings. */
export type DataKind = "measured" | "calculated" | "predicted" | "human";
const KIND_META: Record<DataKind, { label: string; tone: Tone; title: string }> = {
  measured: { label: "Simulated measurement", tone: "blue", title: "Values recorded in the session data (synthetic in this demo)." },
  calculated: { label: "Calculated", tone: "teal", title: "Derived from session data by a documented calculation." },
  predicted: { label: "Model prediction", tone: "violet", title: "Output of the statistical model; an estimate, not an observation." },
  human: { label: "User-entered", tone: "amber", title: "Settings or data supplied by the person using this application." },
};
export function DataTag({ kind }: { kind: DataKind }) {
  const m = KIND_META[kind];
  return (
    <Badge tone={m.tone} title={m.title}>
      {m.label}
    </Badge>
  );
}

export function TrendBadge({ direction }: { direction: TrendDirection }) {
  const tone: Record<TrendDirection, Tone> = { upward: "teal", downward: "amber", no_clear_trend: "slate", insufficient: "slate" };
  return <Badge tone={tone[direction]}>{TREND_LABELS[direction]}</Badge>;
}

export function Button({
  variant = "secondary",
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" }) {
  const styles = {
    primary: "bg-navy-800 text-white hover:bg-navy-900 disabled:bg-slate-300",
    secondary: "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:text-slate-400",
    ghost: "text-slate-600 hover:bg-slate-100",
  }[variant];
  return (
    <button
      type="button"
      className={cx(
        "inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:cursor-not-allowed",
        styles,
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export const inputClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 shadow-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20";

export function Field({ label, htmlFor, children, className }: { label: string; htmlFor: string; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="mb-1 block text-xs font-medium text-slate-600">
        {label}
      </label>
      {children}
    </div>
  );
}

export function Notice({ tone = "info", title, children }: { tone?: "info" | "warning" | "neutral"; title?: string; children: ReactNode }) {
  const styles = {
    info: "border-blue-200 bg-blue-50 text-blue-900",
    warning: "border-amber-200 bg-amber-50 text-amber-900",
    neutral: "border-slate-200 bg-slate-50 text-slate-700",
  }[tone];
  const Icon = tone === "warning" ? AlertTriangle : Info;
  return (
    <div className={cx("flex gap-3 rounded-lg border p-3 text-sm", styles)} role={tone === "warning" ? "alert" : "note"}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div className="min-w-0">
        {title && <p className="font-semibold">{title}</p>}
        <div className="space-y-1">{children}</div>
      </div>
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center">
      <p className="font-medium text-slate-700">{title}</p>
      {children && <div className="mt-1 text-sm text-slate-500">{children}</div>}
    </div>
  );
}

/** Renders children only once the active dataset is available. */
export function DataGate({ children }: { children: ReactNode }) {
  const { status, loadError } = useData();
  if (status === "loading")
    return (
      <div className="flex items-center gap-2 py-20 text-slate-500" role="status">
        <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> Loading synthetic sample dataset…
      </div>
    );
  if (status === "error")
    return (
      <Notice tone="warning" title="The sample dataset could not be loaded">
        <p>{loadError}</p>
        <p>You can still upload a CSV on the Data &amp; Upload page.</p>
      </Notice>
    );
  return <>{children}</>;
}

export function SortHeader<K extends string>({
  label,
  k,
  sort,
  onSort,
  align = "left",
}: {
  label: string;
  k: K;
  sort: { key: K; dir: "asc" | "desc" };
  onSort: (k: K) => void;
  align?: "left" | "right";
}) {
  const active = sort.key === k;
  return (
    <th scope="col" aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"} className={cx("px-3 py-2 font-medium", align === "right" && "text-right")}>
      <button type="button" onClick={() => onSort(k)} className="inline-flex items-center gap-1 hover:text-navy-900">
        {label}
        <span aria-hidden className={cx("text-[10px]", active ? "text-teal-700" : "text-slate-300")}>
          {active ? (sort.dir === "asc" ? "▲" : "▼") : "▲▼"}
        </span>
      </button>
    </th>
  );
}
