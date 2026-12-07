"use client";

// Vyšetření pacienta (#93): seznam PG/PSG výsledků, každý s výsledkovým listem ve formě FN Brno.
import Link from "next/link";
import { useEffect, useState } from "react";
import { FileText } from "@/components/icons";
import { Card, Empty, ErrorBox, Loading, PageHeader, Pill, linkButton } from "@/components/ui";
import { ApiError, api, czDate } from "@/lib/api";

type Row = { id: string; kind: string; title: string; date: string; conclusion: string | null; has_sheet: boolean };

export function StudyList({ patientId }: { patientId: string }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    api<Row[]>(`/patients/${patientId}/studies`).then(setRows).catch((e) => { setErr(e instanceof ApiError ? e.message : String(e)); setRows([]); });
  }, [patientId]);
  return (
    <div className="space-y-6">
      <PageHeader title="Vyšetření" sub="Výsledky polygrafie a polysomnografie. Výsledkový list má stejné rozložení jako formuláře FN Brno a jde vytisknout." />
      <ErrorBox error={err} />
      <Card>
        {!rows ? <Loading /> : rows.length === 0 ? <Empty>Pacient zatím nemá žádné vyšetření. Výsledek přidáte importem exportu z Noxu (Import dat nebo Složka).</Empty> : (
          <ul className="divide-y divide-line" data-testid="study-list">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                <span className="grid size-10 place-items-center rounded-lg bg-primary-soft text-primary"><FileText aria-hidden="true" className="size-5" /></span>
                <div className="min-w-0 flex-1 basis-72">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">{r.title} <Pill tone="neutral">{r.kind.toUpperCase()}</Pill>{!r.has_sheet && <Pill tone="warn">bez úplného exportu</Pill>}</p>
                  <p className="text-[0.9rem] text-muted">{czDate(r.date)}{r.conclusion ? ` · ${r.conclusion}` : ""}</p>
                </div>
                <Link href={`/pacienti/${patientId}/vysetreni/${r.id}`} className={linkButton("primary")}>Výsledkový list</Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
