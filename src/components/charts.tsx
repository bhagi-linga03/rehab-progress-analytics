"use client";

import type { ReactNode } from "react";
import { ResponsiveContainer } from "recharts";

export const C = {
  teal: "#0d9488",
  blue: "#2563eb",
  navy: "#13315c",
  amber: "#d97706",
  slate: "#64748b",
  violet: "#7c3aed",
  rose: "#e11d48",
  grid: "#e2e8f0",
};

export const axisProps = { tick: { fontSize: 12, fill: "#475569" }, tickLine: false, axisLine: { stroke: "#cbd5e1" } } as const;

export function ChartBox({ height = 280, children, label }: { height?: number; children: ReactNode; label: string }) {
  return (
    <div role="img" aria-label={label} style={{ width: "100%", height }}>
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        {children as React.ReactElement}
      </ResponsiveContainer>
    </div>
  );
}

export const fmtTooltip = (v: unknown) => (typeof v === "number" ? (Number.isInteger(v) ? String(v) : v.toFixed(1)) : String(v ?? "—"));
