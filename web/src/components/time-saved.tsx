"use client";

// Dlaždice „Ušetřený čas“ na přehledu (docs/05 §4.8). Když endpoint neodpoví, dlaždice se nevykreslí.
import { useEffect, useState } from "react";
import { KpiCard } from "@/components/ui";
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
