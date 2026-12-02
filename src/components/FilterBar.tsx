"use client";

import { RotateCcw } from "lucide-react";
import { useData } from "@/context/DataContext";
import { Button, Field, inputClass } from "./ui";

export function FilterBar({ showParticipant = true }: { showParticipant?: boolean }) {
  const { filters, setFilters, resetFilters, filtersActive, exerciseTypes, participants, dateBounds, sessions, dataset } = useData();
  const invalidRange = filters.from && filters.to && filters.from > filters.to;
  return (
    <div className="mb-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Field label="From date" htmlFor="f-from">
          <input
            id="f-from"
            type="date"
            className={inputClass}
            value={filters.from}
            min={dateBounds?.[0]}
            max={dateBounds?.[1]}
            onChange={(e) => setFilters({ ...filters, from: e.target.value })}
          />
        </Field>
        <Field label="To date" htmlFor="f-to">
          <input
            id="f-to"
            type="date"
            className={inputClass}
            value={filters.to}
            min={dateBounds?.[0]}
            max={dateBounds?.[1]}
            onChange={(e) => setFilters({ ...filters, to: e.target.value })}
          />
        </Field>
        <Field label="Exercise type" htmlFor="f-ex">
          <select id="f-ex" className={inputClass} value={filters.exercise} onChange={(e) => setFilters({ ...filters, exercise: e.target.value })}>
            <option value="all">All exercise types</option>
            {exerciseTypes.map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
        </Field>
        {showParticipant && (
          <Field label="Participant" htmlFor="f-p">
            <select id="f-p" className={inputClass} value={filters.participant} onChange={(e) => setFilters({ ...filters, participant: e.target.value })}>
              <option value="all">All participants</option>
              {participants.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </Field>
        )}
        <div className="col-span-2 flex items-end md:col-span-1">
          <Button onClick={resetFilters} disabled={!filtersActive} className="w-full">
            <RotateCcw className="h-4 w-4" aria-hidden /> Reset filters
          </Button>
        </div>
      </div>
      <p className="mt-3 text-xs text-slate-500" aria-live="polite">
        {invalidRange ? (
          <span className="text-rose-700">The start date is after the end date, so no sessions match.</span>
        ) : (
          <>
            Showing <strong className="text-slate-700">{sessions.length}</strong> of {dataset?.sessions.length ?? 0} analysed sessions
            {dateBounds && (
              <>
                {" "}
                · data spans {dateBounds[0]} to {dateBounds[1]}
              </>
            )}
          </>
        )}
      </p>
    </div>
  );
}
