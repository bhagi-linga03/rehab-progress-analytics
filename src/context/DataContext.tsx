"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  DEFAULT_FILTERS,
  type Filters,
  type OverviewMetrics,
  type ParticipantSummary,
  applyFilters,
  overviewMetrics,
  participantSummaries,
} from "@/lib/analytics";
import { type Dataset, buildDataset, dayToIso } from "@/lib/ingest";
import { type ModelResult, trainAndEvaluate } from "@/lib/model";
import { DEFAULT_MONITORING, type Flag, type MonitoringSettings, monitorAll } from "@/lib/monitoring";
import type { Session } from "@/lib/schema";

export const SAMPLE_CSV_PATH = "/data/sample_sessions.csv";

interface DataState {
  status: "loading" | "ready" | "error";
  loadError: string | null;
  sample: Dataset | null;
  uploaded: Dataset | null;
  active: "sample" | "upload";
  dataset: Dataset | null;
  setActive: (a: "sample" | "upload") => void;
  setUploaded: (d: Dataset | null) => void;
  filters: Filters;
  setFilters: (f: Filters) => void;
  resetFilters: () => void;
  filtersActive: boolean;
  /** Cleaned sessions after the global filters. */
  sessions: Session[];
  summaries: ParticipantSummary[];
  overview: OverviewMetrics | null;
  monitoring: MonitoringSettings;
  setMonitoring: (m: MonitoringSettings) => void;
  flags: Flag[];
  /** Model trained on the full active dataset (not affected by filters). */
  model: ModelResult | null;
  participants: string[];
  exerciseTypes: string[];
  dateBounds: [string, string] | null;
  selectedParticipant: string | null;
  setSelectedParticipant: (p: string) => void;
}

const Ctx = createContext<DataState | null>(null);

export function DataProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<DataState["status"]>("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sample, setSample] = useState<Dataset | null>(null);
  const [uploaded, setUploadedState] = useState<Dataset | null>(null);
  const [active, setActiveState] = useState<"sample" | "upload">("sample");
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [monitoring, setMonitoring] = useState<MonitoringSettings>(DEFAULT_MONITORING);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(SAMPLE_CSV_PATH)
      .then((r) => {
        if (!r.ok) throw new Error(`Sample data request failed (HTTP ${r.status}).`);
        return r.text();
      })
      .then((text) => {
        if (cancelled) return;
        const { dataset, structure } = buildDataset(text, "Synthetic sample (sample_sessions.csv)", "sample", new Date().toISOString());
        if (!dataset) throw new Error(structure.errors.join(" "));
        setSample(dataset);
        setStatus("ready");
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setLoadError(e instanceof Error ? e.message : "Unknown error loading sample data.");
        setStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const dataset = active === "upload" && uploaded ? uploaded : sample;

  const setActive = useCallback((a: "sample" | "upload") => {
    setActiveState(a);
    setFilters(DEFAULT_FILTERS);
    setSelected(null);
  }, []);

  const setUploaded = useCallback((d: Dataset | null) => {
    setUploadedState(d);
    setActiveState(d ? "upload" : "sample");
    setFilters(DEFAULT_FILTERS);
    setSelected(null);
  }, []);

  const allSessions = useMemo(() => dataset?.sessions ?? [], [dataset]);
  const sessions = useMemo(() => applyFilters(allSessions, filters), [allSessions, filters]);
  const summaries = useMemo(() => participantSummaries(sessions), [sessions]);
  const overview = useMemo(() => (dataset ? overviewMetrics(sessions, summaries) : null), [dataset, sessions, summaries]);
  const flags = useMemo(() => monitorAll(sessions, monitoring), [sessions, monitoring]);
  const model = useMemo(() => (allSessions.length ? trainAndEvaluate(allSessions) : null), [allSessions]);
  const participants = useMemo(() => [...new Set(allSessions.map((s) => s.participantId))].sort(), [allSessions]);
  const exerciseTypes = useMemo(() => [...new Set(allSessions.map((s) => s.exerciseType))].sort(), [allSessions]);
  const dateBounds = useMemo<[string, string] | null>(() => {
    if (!allSessions.length) return null;
    const days = allSessions.map((s) => s.day);
    return [dayToIso(Math.min(...days)), dayToIso(Math.max(...days))];
  }, [allSessions]);

  const selectedParticipant = selected && participants.includes(selected) ? selected : (participants[0] ?? null);

  const value: DataState = {
    status,
    loadError,
    sample,
    uploaded,
    active: active === "upload" && uploaded ? "upload" : "sample",
    dataset,
    setActive,
    setUploaded,
    filters,
    setFilters,
    resetFilters: () => setFilters(DEFAULT_FILTERS),
    filtersActive: JSON.stringify(filters) !== JSON.stringify(DEFAULT_FILTERS),
    sessions,
    summaries,
    overview,
    monitoring,
    setMonitoring,
    flags,
    model,
    participants,
    exerciseTypes,
    dateBounds,
    selectedParticipant,
    setSelectedParticipant: setSelected,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useData(): DataState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useData must be used inside <DataProvider>.");
  return v;
}
