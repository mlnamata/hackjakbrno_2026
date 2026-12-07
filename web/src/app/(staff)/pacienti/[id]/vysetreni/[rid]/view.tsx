"use client";

// Výsledkový list vyšetření ve formě FN Brno (#93), s tiskem na A4 (PG na výšku, PSG na šířku).
import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronLeft, Printer } from "@/components/icons";
import { Button, ErrorBox, Loading } from "@/components/ui";
import { PgSheet, PsgSheet, type Study } from "@/components/study-sheet";
import { ApiError, api } from "@/lib/api";

export function StudyView({ patientId, studyId }: { patientId: string; studyId: string }) {
  const [s, setS] = useState<Study | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    api<Study>(`/patients/${patientId}/studies/${encodeURIComponent(studyId)}`).then(setS).catch((e) => setErr(e instanceof ApiError ? e.message : String(e)));
  }, [patientId, studyId]);
  if (err) return <ErrorBox error={err} />;
  if (!s) return <Loading what="Načítám výsledky vyšetření…" />;
  const psg = s.kind === "psg";
  // nesoulad v datech se ukáže lékaři, ve zdroji se nic neopravuje (AGENTS.md §3)
  const stages = (s.sheet?.sleep_architecture?.stadia ?? []) as { min?: number }[];
  const stageSum = stages.reduce((a, x) => a + (Number(x.min) || 0), 0);
  const tst = s.values.tst_min;
  const mismatch = psg && tst && stageSum && Math.abs(stageSum - tst) > 5 ? `TST ${tst} min neodpovídá součtu stadií ${stageSum.toFixed(1).replace(".", ",")} min. Ověřte ve zdroji, list ukazuje hodnoty, jak jsou.` : null;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/pacienti/${patientId}/vysetreni`} className="inline-flex min-h-10 items-center gap-1 text-[0.92rem] font-semibold text-primary hover:underline"><ChevronLeft aria-hidden="true" className="size-4" />Vyšetření</Link>
        <div className="flex items-center gap-2">
          <span className="text-[0.85rem] text-muted" translate="no">{s.fhir}</span>
          <Button onClick={() => window.print()}><Printer aria-hidden="true" className="size-4" />Tisk ({psg ? "A4 na šířku" : "A4"})</Button>
        </div>
      </div>
      {mismatch && <p role="alert" className="rounded-lg border-l-4 border-l-warn bg-warn-soft px-4 py-3 text-[0.95rem] print:hidden">{mismatch}</p>}
      {!s.sheet && <p className="rounded-lg bg-surface px-4 py-3 text-[0.9rem] text-muted print:hidden">Výsledek nemá uložený celý export přístroje, list je složený z hodnot a tabulek ve FHIR. Prázdná pole ve zdroji chybí.</p>}
      <div className="overflow-x-auto print:overflow-visible">{psg ? <PsgSheet s={s} /> : <PgSheet s={s} />}</div>
      <style>{`@media print { @page { size: A4 ${psg ? "landscape" : "portrait"}; margin: 8mm; } }`}</style>
    </div>
  );
}
