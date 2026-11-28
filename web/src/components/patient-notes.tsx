"use client";

// Poznámky, které pacient v aplikaci sdílel s lékařem (docs/28 §F1). Soukromé poznámky personál nevidí.
import { useEffect, useState } from "react";
import { Card, Empty, Pill } from "@/components/ui";
import { api, czDate } from "@/lib/api";

type Note = { id: number; note_date: string; text: string; for_visit: boolean };

export function PatientNotes({ patientId }: { patientId: string }) {
  const [rows, setRows] = useState<Note[] | null>(null);
  useEffect(() => { api<Note[]>(`/patients/${patientId}/notes`).then(setRows).catch(() => setRows([])); }, [patientId]);
  return (
    <Card title={`Poznámky pacienta${rows?.length ? ` (${rows.length})` : ""}`} description="sdílené z mobilní aplikace">
      {rows === null ? <p className="text-muted">Načítám…</p> : rows.length === 0 ? <Empty>Pacient zatím nic nesdílel.</Empty> : (
        <ul className="divide-y divide-line" data-testid="patient-notes">
          {rows.slice(0, 10).map((n) => (
            <li key={n.id} className="py-2">
              <div className="flex items-center gap-2 text-[0.85rem] text-muted">{czDate(n.note_date)}{n.for_visit && <Pill tone="warn">na kontrolu</Pill>}</div>
              <p className="whitespace-pre-wrap text-[0.95rem]">{n.text}</p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
