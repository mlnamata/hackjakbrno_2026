"use client";

// Deník pacienta ve složce pacienta: co si pacient sám zapsal v mobilní aplikaci (nemoc, potíže s maskou…).
import { useEffect, useState } from "react";
import { Card, Empty, Pill } from "@/components/ui";
import { api, czDate } from "@/lib/api";

type Entry = { id: number; kind: string; label: string; date_from: string; date_to: string | null; note: string | null; created_at: string };

export function PatientDiary({ patientId }: { patientId: string }) {
  const [rows, setRows] = useState<Entry[] | null>(null);
  useEffect(() => { api<Entry[]>(`/patients/${patientId}/diary`).then(setRows).catch(() => setRows([])); }, [patientId]);
  return (
    <Card title={`Deník pacienta${rows?.length ? ` (${rows.length})` : ""}`} description="zápisy pacienta z mobilní aplikace">
      {rows === null ? <p className="text-muted">Načítám…</p> : rows.length === 0 ? <Empty>Pacient si zatím nic nezapsal.</Empty> : (
        <ul className="divide-y divide-line" data-testid="patient-diary">
          {rows.slice(0, 8).map((r) => (
            <li key={r.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2">
              <Pill tone={r.kind === "nemoc" || r.kind === "maska" ? "warn" : "neutral"}>{r.label}</Pill>
              <span className="tabular-nums">{czDate(r.date_from)}{r.date_to ? ` – ${czDate(r.date_to)}` : " – dosud"}</span>
              {r.note && <span className="text-muted">„{r.note}“</span>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
