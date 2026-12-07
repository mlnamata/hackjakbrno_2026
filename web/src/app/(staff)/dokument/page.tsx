"use client";

// Tvorba dokumentu z hlavní navigace: nejdřív výběr pacienta, pak skládání dokumentu (/pacienti/[id]/dokument).
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ChevronRight, Search } from "@/components/icons";
import { Card, Empty, ErrorBox, Loading, PageHeader } from "@/components/ui";
import { api, czDate } from "@/lib/api";
import type { PatientRow } from "@/lib/types";

export default function Page() {
  const [rows, setRows] = useState<PatientRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");

  useEffect(() => {
    api<PatientRow[]>("/patients").then(setRows).catch((e: Error) => setError(e.message));
  }, []);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    const list = rows ?? [];
    return t ? list.filter((r) => `${r.name ?? ""} ${r.rc ?? ""} ${r.display} ${r.dg?.code ?? ""} ${r.dg?.text ?? ""}`.toLowerCase().includes(t)) : list;
  }, [rows, q]);

  return (
    <div className="space-y-6">
      <PageHeader title="Tvorba dokumentu" sub="Vyberte pacienta. Dokument poskládáte z jeho údajů (dotazníky, diagnostika, data z přístroje, tabulky z vyšetření) bez ručního přepisování." />
      <ErrorBox error={error} />
      <Card>
        <label className="relative block">
          <span className="sr-only">Hledat pacienta</span>
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Hledat podle jména, pseudonymu nebo diagnózy (např. Pokorná, S001, G47.3)"
            className="h-12 w-full rounded-lg border border-line bg-white pl-11 pr-3 text-[1rem]" />
        </label>
        {!rows && !error ? <div className="mt-4"><Loading /></div> : shown.length === 0 ? <div className="mt-4"><Empty>Žádný pacient neodpovídá hledání.</Empty></div> : (
          <ul className="mt-4 divide-y divide-line">
            {shown.map((r) => (
              <li key={r.id}>
                <Link href={`/pacienti/${r.id}/dokument`} className="flex min-h-14 items-center gap-4 rounded-lg px-2 py-2 hover:bg-primary-soft">
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{r.name ?? r.display}</span>{r.name && <span className="block text-[0.82rem] text-muted">{r.display}</span>}
                    <span className="block text-[0.9rem] text-muted">{r.dg ? `${r.dg.code} ${r.dg.text}` : "bez diagnózy"} · příští kontrola {czDate(r.next_visit)}</span>
                  </span>
                  <ChevronRight aria-hidden="true" className="size-5 text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
