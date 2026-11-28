"use client";

// Zprávy pro lékaře: eskalace „pacient nepoužívá PAP 5 nocí“ (docs/19). Jen lékař; sestře API vrací 403 a karta se nezobrazí.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Button, Card } from "@/components/ui";
import { api, czDate, postJson } from "@/lib/api";

export type StaffMessage = { id: number; created_at: string; patient_id: string | null; title: string; text: string; severity: string; read: boolean };

export function useUnreadMessages(enabled: boolean, everyMs = 30000) {
  const [rows, setRows] = useState<StaffMessage[]>([]);
  const load = useCallback(() => {
    if (!enabled) return;
    api<StaffMessage[]>("/staff/messages?unread=true&limit=50").then(setRows).catch(() => setRows([]));
  }, [enabled]);
  useEffect(() => {
    load();
    const t = setInterval(load, everyMs);
    return () => clearInterval(t);
  }, [load, everyMs]);
  return { rows, reload: load, setRows };
}

export function DoctorMessages() {
  const { rows, setRows } = useUnreadMessages(true, 15000);

  async function read(id: number) {
    setRows((r) => r.filter((m) => m.id !== id));
    try { await postJson(`/staff/messages/${id}/read`, {}); } catch { /* zpráva se vrátí při dalším načtení */ }
  }

  if (rows.length === 0) return null;
  return (
    <Card title={`Zprávy pro lékaře (${rows.length})`}>
      <ul className="space-y-2">
        {rows.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-line border-l-4 border-l-red-600 bg-red-50/60 p-3">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{m.title}{m.patient_id && <> · <Link href={`/pacienti/${m.patient_id}`} className="text-primary underline-offset-2 hover:underline">{m.patient_id}</Link></>}</p>
              <p className="text-[0.95rem]">{m.text}</p>
              <p className="text-sm text-muted">{czDate(m.created_at)}</p>
            </div>
            <Button variant="secondary" onClick={() => read(m.id)}>Přečteno</Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
