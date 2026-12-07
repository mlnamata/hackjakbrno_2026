"use client";

// Pacienti modulu Cukr (náhled): stejný seznam jako ve spánku, jen jiné sloupce (TIR, GMI, CV, nošení senzoru).
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Moon, Search } from "@/components/icons";
import { Card, Empty, PageHeader, StatusDot } from "@/components/ui";
import { PreviewNotice, TirBar } from "@/components/diabetes-ui";
import { DX_LABEL, SEVERITY_CS, SEVERITY_RANK, TARGETS, display, dmRows } from "@/lib/diabetes";
import { czDate, fmt } from "@/lib/api";

const TONE = { high: "bad", medium: "warn", low: "info" } as const;

export default function SugarPatients() {
  const router = useRouter();
  const rows = dmRows();
  const [q, setQ] = useState("");
  const [only, setOnly] = useState<"all" | "findings" | "E10" | "E11">("all");
  const shown = useMemo(() => rows
    .filter((r) => `${r.p.name} ${r.p.rc} ${display(r.p)}`.toLowerCase().includes(q.trim().toLowerCase()))
    .filter((r) => only === "all" || (only === "findings" ? r.f.length > 0 : r.p.dx === only))
    .sort((a, b) => (a.worst ? SEVERITY_RANK[a.worst] : 9) - (b.worst ? SEVERITY_RANK[b.worst] : 9) || a.p.name.localeCompare(b.p.name, "cs")), [rows, q, only]);
  const counts = { all: rows.length, findings: rows.filter((r) => r.f.length).length, E10: rows.filter((r) => r.p.dx === "E10").length, E11: rows.filter((r) => r.p.dx === "E11").length };

  return (
    <div className="space-y-6">
      <PageHeader title="Pacienti" crumb="Cukr · diabetologie" sub={`${rows.length} pacientů se senzorem glukózy. Klikněte na řádek pro detail.`} />
      <PreviewNotice />
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative min-w-64 flex-1">
          <span className="sr-only">Hledat pacienta</span>
          <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Hledat podle jména, RČ nebo pseudonymu, např. Malá, D002" aria-label="Hledat pacienta"
            className="min-h-12 w-full rounded-lg border border-line bg-white pl-11 pr-4" />
        </label>
        <div className="flex flex-wrap gap-1 rounded-lg bg-white p-1 ring-1 ring-inset ring-line" role="group" aria-label="Filtr pacientů">
          {(["all", "findings", "E10", "E11"] as const).map((k) => (
            <button key={k} type="button" onClick={() => setOnly(k)} aria-pressed={only === k}
              className={`min-h-10 rounded-md px-3.5 text-[0.92rem] ${only === k ? "bg-primary font-semibold text-white" : "text-muted hover:text-foreground"}`}>
              {{ all: "Všichni", findings: "S nálezem", E10: "DM 1. typu", E11: "DM 2. typu" }[k]} <span className="tabular-nums">{counts[k]}</span>
            </button>
          ))}
        </div>
      </div>
      <Card className="!p-0">
        {shown.length === 0 ? <div className="p-6"><Empty>Nikoho takového nemáme. Zkuste jiné jméno nebo zrušte filtr.</Empty></div> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left" data-testid="dm-patients">
              <thead className="border-b border-line bg-white text-[0.88rem] text-muted">
                <tr className="[&>th]:px-3 [&>th]:py-3 [&>th]:font-semibold [&>th:first-child]:pl-5 [&>th:last-child]:pr-5">
                  <th scope="col">Pacient</th>
                  <th scope="col">Diabetes a léčba</th>
                  <th scope="col">Čas v rozmezí <span className="font-normal">14 dní</span></th>
                  <th scope="col" className="whitespace-nowrap text-right">GMI <span className="font-normal">mmol/mol</span></th>
                  <th scope="col" className="text-right">CV</th>
                  <th scope="col" className="text-right">Senzor nošen</th>
                  <th scope="col">Nález</th>
                  <th scope="col" className="text-right">Kontrola</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {shown.map((r) => {
                  const tir = TARGETS[r.p.targets].tir;
                  return (
                    <tr key={r.p.id} onClick={() => router.push(`/diabetes/pacienti/${r.p.id}`)}
                      className="cursor-pointer align-top hover:bg-primary-soft/60 [&>td]:px-3 [&>td]:py-3 [&>td:first-child]:pl-5 [&>td:last-child]:pr-5">
                      <td>
                        <Link href={`/diabetes/pacienti/${r.p.id}`} onClick={(e) => e.stopPropagation()} className="inline-flex min-h-8 items-center gap-2 whitespace-nowrap font-semibold text-foreground hover:text-primary">
                          {r.p.name}
                          {r.p.sleep && <><Moon aria-hidden="true" className="size-4 text-primary" /><span className="sr-only">(sledován i ve Spánku)</span></>}
                        </Link>
                        <span className="block whitespace-nowrap text-[0.82rem] text-muted">{display(r.p)}</span>
                        <span className="block whitespace-nowrap text-[0.82rem] text-muted">RČ {r.p.rc}</span>
                      </td>
                      <td className="min-w-36 text-[0.92rem]">
                        <span className="font-medium">{DX_LABEL[r.p.dx]}</span>
                        <span className="block text-[0.82rem] text-muted">{r.p.therapy}</span>
                      </td>
                      <td className="min-w-40">
                        <p className="mb-1 flex justify-between gap-2 text-[0.85rem]">
                          <span className={`font-semibold tabular-nums ${r.m.inRange >= tir ? "text-foreground" : "text-warn"}`}>{fmt(r.m.inRange, 0)} %</span>
                          <span className="text-muted">cíl &gt; {tir} %</span>
                        </p>
                        <TirBar m={r.m} />
                      </td>
                      <td className="whitespace-nowrap text-right tabular-nums">{r.m.gmi ?? "–"}</td>
                      <td className={`whitespace-nowrap text-right tabular-nums ${r.m.cv !== null && r.m.cv > 36 ? "font-semibold text-warn" : ""}`}>{fmt(r.m.cv)} %</td>
                      <td className={`whitespace-nowrap text-right tabular-nums ${r.m.coverage < 70 ? "font-semibold text-warn" : ""}`}>{fmt(r.m.coverage, 0)} %</td>
                      <td className="min-w-40 text-[0.92rem]">
                        {r.worst ? (
                          <StatusDot tone={TONE[r.worst]}>
                            <span>{r.f.find((x) => x.severity === r.worst)!.title}</span>
                            <span className="sr-only">, závažnost {SEVERITY_CS[r.worst]}</span>
                            {r.f.length > 1 && <span className="text-[0.85rem] text-muted">+{r.f.length - 1}</span>}
                          </StatusDot>
                        ) : <span className="text-muted">v cíli</span>}
                      </td>
                      <td className="whitespace-nowrap text-right text-[0.92rem] tabular-nums">{czDate(r.p.nextVisit)}</td>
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
