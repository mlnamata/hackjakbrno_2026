"use client";

// Dlaždice „Ušetřený čas“ na přehledu (docs/05 §4.8). Když endpoint neodpoví, dlaždice se nevykreslí.
import { useEffect, useState } from "react";
import { KpiCard } from "@/components/ui";
import { Clock3 } from "@/components/icons";
import { api } from "@/lib/api";

type TimeSaved = {
  period: string; minutes: number; counts: Record<string, number>;
  assumptions: { base: string; split: string };
};

export function TimeSavedTile() {
  const [d, setD] = useState<TimeSaved | null>(null);
  useEffect(() => { api<TimeSaved>("/analytics/time-saved?period=today").then(setD).catch(() => setD(null)); }, []);
  if (!d) return null;
  const n = Object.values(d.counts).reduce((a, b) => a + b, 0);
  return (
    <KpiCard label="Ušetřený čas dnes" value={`${d.minutes} min`}
      hint={`${n} akcí v ClinicFlow. ${d.assumptions.base}.`} />
  );
}

/** Stejný údaj jako karta do postranního panelu (předloha: zvýrazněná karta dole v menu). */
export function TimeSavedCard() {
  const [d, setD] = useState<TimeSaved | null>(null);
  useEffect(() => { api<TimeSaved>("/analytics/time-saved?period=today").then(setD).catch(() => setD(null)); }, []);
  if (!d) return null;
  const n = Object.values(d.counts).reduce((a, b) => a + b, 0);
  return (
    <section aria-label="Ušetřený čas dnes" className="relative overflow-hidden rounded-2xl bg-[linear-gradient(140deg,#0e1f4d_0%,#1a3a8f_60%,#1e4bb8_100%)] p-4 text-[#fff]">
      <span aria-hidden="true" className="absolute -right-6 -top-6 size-24 rounded-full bg-[rgba(255,255,255,0.1)]" />
      <p className="flex items-center gap-2 text-[0.82rem] font-semibold text-[rgba(255,255,255,0.80)]"><Clock3 aria-hidden="true" className="size-4" /> Ušetřený čas dnes</p>
      <p className="mt-1 text-[1.9rem] font-extrabold leading-tight tracking-tight tabular-nums">{d.minutes} min</p>
      <p className="mt-1 text-[0.8rem] font-medium text-[rgba(255,255,255,0.70)]">{n} akcí v ClinicFlow</p>
    </section>
  );
}
