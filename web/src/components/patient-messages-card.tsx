"use client";

// Nové zprávy od pacientů na Přehledu: vlákna, která čekají na odpověď personálu (nejnovější nahoře). Klik otevře
// vlákno ve Zprávách pacientů, kde jde rovnou odpovědět. Obnovuje se samo, jako ostatní karty Přehledu.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Card, Empty } from "@/components/ui";
import { api } from "@/lib/api";
import { PatientName } from "@/lib/patient-names";

type Thread = { id: number; patient_id: string; patient_display: string; topic_label: string; status: string;
  unread: number; updated_at: string; last: { author: string; text: string } | null };

const when = (s: string) => {
  const d = new Date(s);
  const today = new Date().toDateString() === d.toDateString();
  return today ? d.toLocaleTimeString("cs-CZ", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleString("cs-CZ", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });
};

export function PatientMessagesCard({ limit = 5 }: { limit?: number }) {
  const [rows, setRows] = useState<Thread[] | null>(null);
  const load = useCallback(() => {
    api<Thread[]>("/threads?status=open")
      .then((t) => setRows([...t].sort((a, b) => b.updated_at.localeCompare(a.updated_at))))
      .catch(() => setRows((r) => r ?? []));
  }, []);
  useEffect(() => { load(); const t = setInterval(load, 15_000); return () => clearInterval(t); }, [load]);

  const shown = (rows ?? []).slice(0, limit);
  return (
    <Card title={`Nové zprávy od pacientů${rows?.length ? ` (${rows.length})` : ""}`} description="čekají na odpověď, obnovuje se samo">
      {rows === null ? <p className="text-muted">Načítám…</p> : rows.length === 0 ? <Empty>Žádná zpráva nečeká na odpověď.</Empty> : (
        <ul className="divide-y divide-line" data-testid="overview-messages">
          {shown.map((t) => (
            <li key={t.id}>
              <Link href={`/zpravy-pacientu?vlakno=${t.id}`} className="block rounded-md py-3 hover:bg-surface">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0 truncate font-semibold text-foreground"><PatientName id={t.patient_id} display={t.patient_display} /></span>
                  <span className="shrink-0 text-[0.8rem] tabular-nums text-muted">{when(t.updated_at)}</span>
                </span>
                <span className="mt-0.5 flex items-center gap-2 text-[0.85rem]">
                  <span className="font-semibold text-primary">{t.topic_label}</span>
                  {t.unread > 0 && <span className="rounded-full bg-warn px-1.5 text-[0.75rem] font-semibold text-white">{t.unread === 1 ? "nová" : `${t.unread} nové`}</span>}
                </span>
                {t.last && <span className="mt-0.5 line-clamp-2 block text-[0.9rem] text-muted">„{t.last.text}“</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {!!rows?.length && (
        <Link href="/zpravy-pacientu" className="mt-2 inline-flex min-h-10 items-center font-semibold text-primary hover:underline">
          {rows.length > limit ? `Všechny zprávy (${rows.length})` : "Otevřít zprávy pacientů"}
        </Link>
      )}
    </Card>
  );
}
