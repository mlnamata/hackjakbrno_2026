"use client";

// Seznam pacientů (docs/24): čísla zarovnaná doprava, tíže jako ukazatel, adherence jako semafor s procentem,
// řazení kliknutím na záhlaví. Celý řádek vede na detail.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Search } from "@/components/icons";
import { AdherenceBadge, Button, Card, Empty, ErrorBox, Loading, PageHeader, SeverityBadge, StatusDot } from "@/components/ui";
import { api, czDate, fmt } from "@/lib/api";
import type { PatientRow } from "@/lib/types";

type SortKey = "id" | "severity" | "ahi" | "ess" | "adherence" | "alerts" | "visit";
const SEV_RANK: Record<string, number> = { none: 0, mild: 1, moderate: 2, severe: 3 };
const alertScore = (r: PatientRow) => r.alerts.reduce((s, a) => s + (a.severity === "high" ? 100 : a.severity === "medium" ? 10 : 1), 0);
const value = (r: PatientRow, k: SortKey): number | string => {
  switch (k) {
    case "severity": return SEV_RANK[r.severity ?? "none"] ?? 0;
    case "ahi": return r.ahi_diag ?? -1;
    case "ess": return r.ess_last ?? -1;
    case "adherence": return r.adherence_30d_pct ?? 999;
    case "alerts": return alertScore(r);
    case "visit": return r.next_visit ?? "9999";
    default: return r.id;
  }
};

type Sort = { k: SortKey; desc: boolean };
function Th({ k, children, right = false, pad = false, sort, onSort }: { k: SortKey; children: React.ReactNode; right?: boolean; pad?: boolean; sort: Sort; onSort: (k: SortKey) => void }) {
  const active = sort.k === k;
  const Icon = sort.desc ? ArrowDown : ArrowUp;
  return (
    <th scope="col" aria-sort={active ? (sort.desc ? "descending" : "ascending") : "none"} className={`py-2 font-semibold ${right ? "text-right" : ""} ${pad ? "pl-6" : ""}`}>
      <button type="button" onClick={() => onSort(k)}
        className={`inline-flex min-h-10 items-center gap-1 rounded-md px-1 hover:text-foreground ${active ? "text-foreground" : ""}`}>
        {children}{active && <Icon aria-hidden="true" className="size-3.5" />}
      </button>
    </th>
  );
}

export default function Patients() {
  const router = useRouter();
  const [rows, setRows] = useState<PatientRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [only, setOnly] = useState<"all" | "alerts" | "new">("all");
  const [sort, setSort] = useState<Sort>({ k: "id", desc: false });
  const onSort = (k: SortKey) => setSort((s) => ({ k, desc: s.k === k ? !s.desc : k === "alerts" || k === "severity" }));
  useEffect(() => {
    api<PatientRow[]>("/patients").then(setRows).catch((e: Error) => setError(e.message));
  }, []);

  const shown = useMemo(() => {
    const f = (rows ?? []).filter((r) =>
      `${r.display} ${r.name ?? ""} ${r.rc ?? ""}`.toLowerCase().includes(q.trim().toLowerCase()) && (only === "all" || (only === "alerts" ? r.alerts.length > 0 : r.new_on_pap)));
    const dir = sort.desc ? -1 : 1;
    return [...f].sort((a, b) => {
      const x = value(a, sort.k), y = value(b, sort.k);
      return (x < y ? -1 : x > y ? 1 : 0) * dir || a.id.localeCompare(b.id);
    });
  }, [rows, q, only, sort]);

  const counts = { all: rows?.length ?? 0, alerts: rows?.filter((r) => r.alerts.length).length ?? 0, new: rows?.filter((r) => r.new_on_pap).length ?? 0 };

  return (
    <div className="space-y-6">
      <PageHeader title="Pacienti" sub={rows ? `${rows.length} pacientů ve spánkovém centru. Klikněte na řádek pro detail.` : "Načítám…"}
        actions={<Button onClick={() => window.dispatchEvent(new Event("sf-patient-search"))}>Vyhledat pacienta (Alt+P)</Button>} />
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative min-w-64 flex-1">
          <span className="sr-only">Hledat pacienta</span>
          <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Hledat podle jména, RČ nebo pseudonymu, např. Pokorná, S011" aria-label="Hledat pacienta"
            className="min-h-12 w-full rounded-lg border border-line bg-white pl-11 pr-4" />
        </label>
        <div className="flex gap-1 rounded-lg bg-white p-1 ring-1 ring-inset ring-line" role="group" aria-label="Filtr pacientů">
          {(["all", "alerts", "new"] as const).map((k) => (
            <button key={k} type="button" onClick={() => setOnly(k)} aria-pressed={only === k}
              className={`min-h-10 rounded-md px-3.5 text-[0.92rem] ${only === k ? "bg-primary font-semibold text-white" : "text-muted hover:text-foreground"}`}>
              {{ all: "Všichni", alerts: "S varováním", new: "Nováčci (30 dní)" }[k]} <span className="tabular-nums">{counts[k]}</span>
            </button>
          ))}
        </div>
      </div>
      <ErrorBox error={error} />
      <Card className="!p-0">
        {!rows ? <div className="p-6"><Loading /></div> : shown.length === 0 ? <div className="p-6"><Empty>Nikoho takového nemáme. Zkuste jiný pseudonym nebo zrušte filtr.</Empty></div> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="sticky top-0 z-10 border-b border-line bg-white text-[0.88rem] text-muted">
                <tr className="[&>th:first-child]:pl-5 [&>th:last-child]:pr-5">
                  <Th k="id" sort={sort} onSort={onSort}>Pacient</Th>
                  <Th k="severity" sort={sort} onSort={onSort}>Tíže OSA</Th>
                  <Th k="ahi" right sort={sort} onSort={onSort}>AHI dg. → léčba</Th>
                  <Th k="ess" right sort={sort} onSort={onSort}>ESS</Th>
                  <Th k="adherence" sort={sort} onSort={onSort} pad>Adherence 30 dní</Th>
                  <Th k="alerts" sort={sort} onSort={onSort}>Varování</Th>
                  <Th k="visit" right sort={sort} onSort={onSort}>Kontrola</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {shown.map((r) => {
                  const high = r.alerts.filter((a) => a.severity === "high").length;
                  return (
                    <tr key={r.id} onClick={() => router.push(`/pacienti/${r.id}`)}
                      className="cursor-pointer hover:bg-primary-soft/60 [&>td:first-child]:pl-5 [&>td:last-child]:pr-5">
                      <td className="py-2.5">
                        <Link href={`/pacienti/${r.id}`} onClick={(e) => e.stopPropagation()} className="inline-flex min-h-10 items-center font-semibold text-foreground hover:text-primary">
                          {r.name ?? r.display}
                        </Link>
                        {r.name && <span className="block text-[0.82rem] text-muted">{r.display}{r.rc ? ` · RČ ${r.rc}` : ""}</span>}
                        {r.new_on_pap && <span className="ml-2 rounded-full bg-primary-soft px-2 py-0.5 text-[0.8rem] font-semibold text-primary">nováček</span>}
                      </td>
                      <td><SeverityBadge s={r.severity} /></td>
                      <td className="whitespace-nowrap text-right tabular-nums">
                        {fmt(r.ahi_diag)} <span className="text-muted">→</span> <strong className="font-semibold">{fmt(r.ahi_residual)}</strong>
                      </td>
                      <td className="whitespace-nowrap text-right tabular-nums">
                        {r.ess_last ?? "–"}
                        {r.ess_delta !== null && r.ess_delta !== 0 && (
                          <span className={`ml-1 text-[0.85rem] ${r.ess_delta > 0 ? "text-warn" : "text-muted"}`}>({r.ess_delta > 0 ? "+" : ""}{r.ess_delta})</span>
                        )}
                      </td>
                      <td className="pl-6"><AdherenceBadge c={r.adherence_category} pct={r.adherence_30d_pct} /></td>
                      <td className="whitespace-nowrap">
                        {r.alerts.length ? (
                          <StatusDot tone={high ? "bad" : r.alerts.some((a) => a.severity === "medium") ? "warn" : "info"}>
                            <span className="tabular-nums">{r.alerts.length}</span>
                            {high > 0 && <span className="text-[0.85rem] text-muted">({high} vysoká)</span>}
                          </StatusDot>
                        ) : <span className="text-muted">–</span>}
                      </td>
                      <td className="whitespace-nowrap text-right text-[0.92rem] tabular-nums">{czDate(r.next_visit)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
