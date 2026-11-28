"use client";

// Přehled dotazníků odeslaných z tabletů a telefonů (GET /kiosk/submissions), obnovuje se každých 5 s.
import Link from "next/link";
import { useEffect, useState } from "react";
import { Card } from "@/components/ui";
import { api } from "@/lib/api";

type Sub = { id: number; patient_id: string; patient_display: string; submitted_at: string; device: string | null; ess_total: number; label: string; bmi: number | null; stored: string };

const time = (iso: string) => new Date(iso).toLocaleTimeString("cs-CZ", { hour: "2-digit", minute: "2-digit" });

export function SubmissionsFeed({ title = "Nové dotazníky", limit = 8 }: { title?: string; limit?: number }) {
  const [rows, setRows] = useState<Sub[] | null>(null);
  useEffect(() => {
    const load = () => api<Sub[]>(`/kiosk/submissions?limit=${limit}`).then(setRows).catch(() => setRows((r) => r ?? []));
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [limit]);

  return (
    <Card title={title}>
      {rows === null ? <p className="text-muted">Načítám…</p> : rows.length === 0 ? <p className="text-muted">Zatím nic neodeslali.</p> : (
        <ul className="divide-y divide-line">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
              <span className="w-14 text-muted tabular-nums">{time(r.submitted_at)}</span>
              <Link href={`/pacienti/${r.patient_id}`} className="inline-flex min-h-11 min-w-[11rem] flex-1 items-center whitespace-nowrap font-medium text-primary underline-offset-2 hover:underline">{r.patient_display}</Link>
              <span><strong className="tabular-nums">ESS {r.ess_total}</strong> <span className="text-muted">· {r.label}</span></span>
              {r.bmi !== null && <span className="text-muted">BMI {r.bmi.toLocaleString("cs-CZ")}</span>}
              {r.device && <span className="rounded-full bg-primary-soft px-2.5 py-0.5 text-sm text-primary">{r.device}</span>}
              {r.stored === "outbox" && <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-sm text-amber-900" title="FHIR server byl nedostupný, záznam se dosílá">čeká na zápis</span>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
