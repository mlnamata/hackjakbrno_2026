"use client";

// Seznam pacientů (docs/04 §6): filtry, hledání, řazení, proklik na detail.
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { SeverityChip } from "@/components/ui";
import { loadPatients, type PatientRow } from "@/lib/patients";

const SEV_RANK = { high: 0, medium: 1, low: 2 } as const;
const CAT: Record<string, { label: string; cls: string }> = {
  good: { label: "dobrá", cls: "text-[#1B6B3A]" },
  risk: { label: "riziko", cls: "text-[#8A5200]" },
  poor: { label: "nedostatečná", cls: "text-[#B42318]" },
};
const OSA: Record<string, string> = { mild: "lehká", moderate: "střední", severe: "těžká" };

type Filter = "all" | "alerts" | "pap" | "nopap";
type Sort = "alerts" | "id" | "adherence" | "visit";

const worst = (p: PatientRow) => (p.alerts.length ? Math.min(...p.alerts.map((a) => SEV_RANK[a.severity])) : 9);

export default function PatientsPage() {
  const [rows, setRows] = useState<PatientRow[] | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("alerts");
  const [q, setQ] = useState("");

  useEffect(() => { loadPatients().then((r) => setRows(r.patients)); }, []);

  const shown = useMemo(() => {
    const list = (rows ?? [])
      .filter((p) => (filter === "alerts" ? p.alerts.length > 0 : filter === "pap" ? p.on_pap : filter === "nopap" ? !p.on_pap : true))
      .filter((p) => !q || p.display.toLowerCase().includes(q.toLowerCase()));
    const cmp: Record<Sort, (a: PatientRow, b: PatientRow) => number> = {
      alerts: (a, b) => worst(a) - worst(b) || b.alerts.length - a.alerts.length || a.id.localeCompare(b.id),
      id: (a, b) => a.id.localeCompare(b.id),
      adherence: (a, b) => (a.adherence_30d_pct ?? 999) - (b.adherence_30d_pct ?? 999),
      visit: (a, b) => (a.next_visit ?? "9").localeCompare(b.next_visit ?? "9"),
    };
    return [...list].sort(cmp[sort]);
  }, [rows, filter, sort, q]);

  const FILTERS: [Filter, string][] = [["all", "Všichni"], ["alerts", "S varováním"], ["pap", "Na PAP"], ["nopap", "Bez PAP"]];

  return (
    <main className="flex flex-col gap-5 p-5 md:p-9">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight">Pacienti</h1>
          <p className="mt-1 text-[15px] text-[#4B6468]">{rows ? `${shown.length} z ${rows.length}` : "Načítám…"} · pseudonymy, ne jména</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <label className="flex h-11 min-w-56 items-center rounded-xl border border-[#D3E0E1] bg-white px-3.5">
            <span className="sr-only">Hledat pacienta</span>
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Hledat (S001…)" className="w-full bg-transparent text-[15px] outline-none placeholder:text-[#4B6468]" />
          </label>
          <label className="flex h-11 items-center gap-2 rounded-xl border border-[#D3E0E1] bg-white px-3 text-sm">
            Řadit
            <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="bg-transparent font-semibold outline-none">
              <option value="alerts">dle varování</option>
              <option value="id">dle ID</option>
              <option value="adherence">dle adherence (nejhorší)</option>
              <option value="visit">dle kontroly</option>
            </select>
          </label>
        </div>
      </header>

      <div className="flex flex-wrap gap-2 text-sm font-semibold" role="group" aria-label="Filtr">
        {FILTERS.map(([f, l]) => (
          <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}
            className={`h-9 rounded-full px-3.5 ${filter === f ? "bg-[#0B3A40] text-white" : "bg-[#EAF1F1] hover:bg-[#DCE9E9]"}`}>{l}</button>
        ))}
      </div>

      <div tabIndex={0} role="region" aria-label="Seznam pacientů" className="overflow-x-auto rounded-2xl border border-[#DCE7E8] bg-white">
        <table className="w-full min-w-[760px] border-collapse text-[14px]">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wider text-[#4B6468]">
              {["Pacient", "Diagnóza", "AHI diag → rez.", "ESS", "Adherence 30 d", "Varování", "Kontrola"].map((h) => (
                <th key={h} className="px-4 py-3 font-semibold">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p.id} className="border-t border-[#E5EEEE] hover:bg-[#F7FAFA]">
                <td className="px-4 py-3"><Link href={`/pacienti/${p.id}`} className="font-semibold text-[#0A5B63] underline-offset-2 hover:underline">{p.display}</Link></td>
                <td className="px-4 py-3 text-[#4B6468]">{p.severity ? `OSA ${OSA[p.severity] ?? p.severity}` : "údaj chybí"}</td>
                <td className="px-4 py-3">{p.ahi_diag ?? "–"} → {p.ahi_residual ?? "–"}</td>
                <td className="px-4 py-3">{p.ess_last ?? "–"}{p.ess_delta ? <span className={p.ess_delta > 0 ? "ml-1 font-semibold text-[#B42318]" : "ml-1 text-[#1B6B3A]"}>({p.ess_delta > 0 ? "+" : ""}{p.ess_delta})</span> : null}</td>
                <td className="px-4 py-3">{p.on_pap && p.adherence_30d_pct !== null ? <span className={`font-semibold ${CAT[p.adherence_category ?? "good"].cls}`}>{Math.round(p.adherence_30d_pct)} % · {CAT[p.adherence_category ?? "good"].label}</span> : <span className="text-[#4B6468]">bez PAP</span>}</td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-1.5">
                    {p.alerts.length === 0 && <span className="text-[#4B6468]">–</span>}
                    {p.alerts.slice(0, 2).map((a) => <SeverityChip key={a.code} severity={a.severity} />)}
                    {p.alerts.length > 2 && <span className="text-xs text-[#4B6468]">+{p.alerts.length - 2}</span>}
                  </div>
                </td>
                <td className="px-4 py-3 text-[#4B6468]">{p.next_visit ?? "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows && shown.length === 0 && <p className="p-6 text-[#4B6468]">Nikdo neodpovídá filtru.</p>}
      </div>
    </main>
  );
}
