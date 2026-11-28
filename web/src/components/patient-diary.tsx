"use client";

// Deník pacienta ve složce pacienta: co si pacient sám zapsal v mobilní aplikaci (nemoc, potíže s maskou…).
import { useCallback, useEffect, useState } from "react";
import { useRole } from "@/lib/role";
import { Button, Card, Empty, Pill } from "@/components/ui";
import { api, czDate, postJson } from "@/lib/api";

type Entry = { id: number; kind: string; label: string; date_from: string; date_to: string | null; note: string | null; created_at: string };

export function PatientDiary({ patientId }: { patientId: string }) {
  const [rows, setRows] = useState<Entry[] | null>(null);
  const [until, setUntil] = useState<Record<number, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const role = useRole();
  const doctor = role === "doctor" || role === "admin"; // omluvu nad 14 nocí prodlužuje jen lékař
  const load = useCallback(() => api<Entry[]>(`/patients/${patientId}/diary`).then(setRows).catch(() => setRows([])), [patientId]);
  useEffect(() => { void load(); }, [load]);
  async function extend(id: number) {
    const u = until[id];
    if (!u) return;
    try { await postJson(`/patients/${patientId}/sick/${id}/extend`, { until: u }); setMsg(`Omluva prodloužena do ${czDate(u)}.`); } catch { setMsg("Prodloužení se nepodařilo."); }
    void load();
  }
  return (
    <Card title={`Deník pacienta${rows?.length ? ` (${rows.length})` : ""}`} description="zápisy pacienta z mobilní aplikace">
      {rows === null ? <p className="text-muted">Načítám…</p> : rows.length === 0 ? <Empty>Pacient si zatím nic nezapsal.</Empty> : (
        <ul className="divide-y divide-line" data-testid="patient-diary">
          {rows.slice(0, 8).map((r) => (
            <li key={r.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2">
              <Pill tone={r.kind === "nemoc" || r.kind === "maska" ? "warn" : "neutral"}>{r.label}</Pill>
              <span className="tabular-nums">{czDate(r.date_from)}{r.date_to ? ` – ${czDate(r.date_to)}` : " – dosud"}</span>
              {r.note && <span className="text-muted">„{r.note}“</span>}
              {r.kind === "nemoc" && doctor && (
                <span className="ml-auto flex items-center gap-2">
                  <input type="date" aria-label="Prodloužit omluvu do" value={until[r.id] ?? ""} onChange={(e) => setUntil((x) => ({ ...x, [r.id]: e.target.value }))} className="h-9 rounded-md border border-line px-2 text-[0.85rem]" />
                  <Button size="sm" variant="secondary" disabled={!until[r.id]} onClick={() => extend(r.id)}>Prodloužit omluvu</Button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {msg && <p role="status" className="mt-2 text-[0.9rem] text-ok">{msg}</p>}
    </Card>
  );
}
