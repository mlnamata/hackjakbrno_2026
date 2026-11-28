"use client";

// Přehled dotazníků odeslaných z tabletů a telefonů (GET /kiosk/submissions), obnovuje se každých 5 s.
import Link from "next/link";
import { useEffect, useState } from "react";
import { Card, Empty, Pill } from "@/components/ui";
import { api } from "@/lib/api";
import { nameOr, usePatientNames } from "@/lib/patient-names";

type Sub = { id: number; patient_id: string; patient_display: string; submitted_at: string; device: string | null; ess_total: number | null; label: string; title?: string | null; bmi: number | null; stored: string };

const time = (iso: string) => new Date(iso).toLocaleTimeString("cs-CZ", { hour: "2-digit", minute: "2-digit" });

export function SubmissionsFeed({ title = "Nové dotazníky", limit = 8, compact = false }: { title?: string; limit?: number; compact?: boolean }) {
  const names = usePatientNames();
  const [rows, setRows] = useState<Sub[] | null>(null);
  useEffect(() => {
    const load = () => api<Sub[]>(`/kiosk/submissions?limit=${limit}`).then(setRows).catch(() => setRows((r) => r ?? []));
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [limit]);

  return (
    <Card title={title} description={compact ? "z tabletu, telefonu a aplikace, obnovuje se samo" : undefined}>
      {rows === null ? <p className="text-muted">Načítám…</p> : rows.length === 0 ? <Empty>Zatím nikdo nic neodeslal.</Empty> : (
        <ul className="divide-y divide-line">
          {rows.map((r) => (
            <li key={r.id} className={`grid grid-cols-[3.25rem_1fr] gap-x-3 py-3 ${compact ? "" : "sm:grid-cols-[4rem_minmax(12rem,16rem)_1fr]"}`}>
              <span className="pt-0.5 text-[0.9rem] tabular-nums text-muted">{time(r.submitted_at)}</span>
              <Link href={`/pacienti/${r.patient_id}`} className="inline-flex min-h-8 items-center font-semibold text-foreground underline-offset-2 hover:text-primary hover:underline">{nameOr(names, r.patient_id, r.patient_display)}</Link>
              <div className={`col-start-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.92rem] ${compact ? "" : "sm:col-start-3 sm:row-start-1"}`}>
                {r.ess_total !== null
                  ? <span><strong className="tabular-nums">ESS {r.ess_total}</strong> <span className="text-muted">· {r.label}</span></span>
                  : <strong>{r.title ?? r.label}</strong>}
                {r.ess_total !== null && r.title && !r.title.startsWith("Vstupní") && <span className="text-muted">{r.title}</span>}
                {r.bmi !== null && <span className="text-muted">BMI {r.bmi.toLocaleString("cs-CZ")}</span>}
                {r.device && <Pill tone="info">{r.device}</Pill>}
                {r.stored === "outbox" && <Pill tone="warn"><span title="FHIR server byl nedostupný, záznam se dosílá">čeká na zápis</span></Pill>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
