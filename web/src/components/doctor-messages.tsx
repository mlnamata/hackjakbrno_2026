"use client";

// Zprávy pro lékaře: eskalace „pacient nepoužívá PAP 5 nocí“ (docs/19). Jen lékař; sestře API vrací 403 a karta se nezobrazí.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Button, Card } from "@/components/ui";
import { api, czDate, postJson } from "@/lib/api";
import { canDoctorCards, useRole } from "@/lib/role";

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
  const { rows, setRows } = useUnreadMessages(canDoctorCards(useRole()), 15000);
  const [all, setAll] = useState(false);

  async function read(id: number) {
    setRows((r) => r.filter((m) => m.id !== id));
    try { await postJson(`/staff/messages/${id}/read`, {}); } catch { /* zpráva se vrátí při dalším načtení */ }
  }

  async function readAll() {
    const ids = rows.map((m) => m.id);
    setRows([]);
    await Promise.all(ids.map((id) => postJson(`/staff/messages/${id}/read`, {}).catch(() => undefined)));
  }

  if (rows.length === 0) return null;
  const shown = all ? rows : rows.slice(0, 3);
  return (
    <Card title={`Zprávy pro lékaře (${rows.length})`} actions={rows.length > 1 ? <Button variant="ghost" onClick={readAll}>Označit vše jako přečtené</Button> : undefined}>
      <ul className="space-y-2">
        {shown.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-line border-l-4 border-l-red-600 bg-red-50/60 p-3">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{m.title}{m.patient_id && <> · <Link href={`/pacienti/${m.patient_id}`} className="text-primary underline underline-offset-2">{m.patient_id}</Link></>}</p>
              <p className="text-[0.95rem]">{m.text}</p>
              <p className="text-sm text-muted">{czDate(m.created_at)}</p>
            </div>
            <Button variant="secondary" onClick={() => read(m.id)}>Přečteno</Button>
          </li>
        ))}
      </ul>
      {rows.length > 3 && (
        <button type="button" onClick={() => setAll((v) => !v)} className="mt-3 inline-flex min-h-11 items-center text-sm font-medium text-primary underline underline-offset-2">
          {all ? "Zobrazit méně" : `Zobrazit všech ${rows.length}`}
        </button>
      )}
    </Card>
  );
}
