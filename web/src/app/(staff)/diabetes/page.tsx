"use client";

// Přehled modulu Cukr (náhled, docs/30 „další kandidáti: diabetes, CGM“). Stejná logika jako přehled spánku:
// pás čísel, pacienti k posouzení seřazení podle závažnosti nálezů, vpravo kohorta a zdroje dat.
// Data jsou syntetická (lib/diabetes.ts), nálezy počítá deterministický kód podle konsenzu TIR.
import Link from "next/link";
import { useMemo, useState } from "react";
import { ChevronRight, Moon } from "lucide-react";
import { Card, KpiCard, PageHeader, StatusDot, linkButton } from "@/components/ui";
import { PreviewNotice, TirBar } from "@/components/diabetes-ui";
import { DAYS, DX_LABEL, SEVERITY_CS, SEVERITY_RANK, TARGETS, dayDate, display, dmRows, type DmRow, type Severity } from "@/lib/diabetes";
import { rememberPurpose } from "@/lib/purpose";

const BAR: Record<Severity, string> = { high: "bg-bad", medium: "bg-warn", low: "bg-info" };
const TXT: Record<Severity, string> = { high: "text-bad", medium: "text-warn", low: "text-info" };
const pctTxt = (x: number) => `${x.toLocaleString("cs-CZ", { maximumFractionDigits: 0 })} %`;
const plural = (n: number) => (n === 1 ? "pacient" : n >= 2 && n <= 4 ? "pacienti" : "pacientů");

function PatientItem({ r, only }: { r: DmRow; only?: Severity[] }) {
  const f = only ? r.f.filter((x) => only.includes(x.severity)) : r.f;
  const sev = f[0]?.severity ?? "low";
  return (
    <li className="relative flex flex-wrap items-start gap-x-4 gap-y-2 py-3 pl-5" data-testid={`dm-wl-${r.p.id}`}>
      <span aria-hidden="true" className={`absolute bottom-3 left-0 top-3 w-1 rounded-full ${BAR[sev]}`} />
      <div className="min-w-0 flex-1 basis-64">
        <p className="flex flex-wrap items-baseline gap-x-3">
          <Link href={`/diabetes/pacienti/${r.p.id}`} className="font-semibold text-foreground underline-offset-2 hover:text-primary hover:underline">{r.p.name}</Link>
          <span className="text-[0.85rem] text-muted">{display(r.p)} · {DX_LABEL[r.p.dx]}</span>
        </p>
        <ul className="mt-1 space-y-0.5">
          {f.map((x) => (
            <li key={x.code} className="flex flex-wrap items-baseline gap-x-2">
              <span className="sr-only">{SEVERITY_CS[x.severity]} závažnost:</span>
              <span className={`font-semibold ${TXT[x.severity]}`}>{x.title}</span>
              <span className="text-[0.95rem] text-muted">{x.text}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="w-40 shrink-0 pt-1">
        <p className="mb-1 flex justify-between text-[0.8rem] text-muted"><span>TIR</span><span className="font-semibold tabular-nums text-foreground">{pctTxt(r.m.inRange)}</span></p>
        <TirBar m={r.m} />
      </div>
      <Link href={`/diabetes/pacienti/${r.p.id}`} className={`${linkButton("secondary")} min-h-10 shrink-0 px-3`} aria-label={`Otevřít ${r.p.name}`}>Otevřít</Link>
    </li>
  );
}

export default function SugarOverview() {
  const rows = dmRows();
  const [filter, setFilter] = useState<"all" | "high" | "medium">("all");
  const sorted = useMemo(() => [...rows].sort((a, b) =>
    (a.worst ? SEVERITY_RANK[a.worst] : 9) - (b.worst ? SEVERITY_RANK[b.worst] : 9) || a.m.inRange - b.m.inRange), [rows]);
  const clinical = sorted.filter((r) => r.f.some((x) => x.severity !== "low"));
  const high = clinical.filter((r) => r.worst === "high"), medium = clinical.filter((r) => r.worst === "medium");
  const technical = sorted.filter((r) => r.f.some((x) => x.severity === "low"));
  const hypo = rows.filter((r) => r.f.some((x) => ["tbr", "tbr2", "night"].includes(x.code))).length;
  const atGoal = rows.filter((r) => r.m.inRange >= TARGETS[r.p.targets].tir).length;
  const meanTir = rows.reduce((s, r) => s + r.m.inRange, 0) / rows.length;
  const from = dayDate(0), to = dayDate(DAYS - 1);
  const period = `${from.getDate()}.–${to.getDate()}. ${to.getMonth() + 1}. ${to.getFullYear()}`;
  const clouds = Object.entries(rows.reduce<Record<string, number>>((a, r) => ({ ...a, [r.p.cloud]: (a[r.p.cloud] ?? 0) + 1 }), {}));
  const both = rows.filter((r) => r.p.sleep);
  const shown = filter === "high" ? high : filter === "medium" ? medium : null;

  return (
    <div className="space-y-6">
      <PageHeader title="Přehled" crumb="Cukr · diabetologie" sub={`Data ze senzorů glukózy za ${DAYS} dní (${period}).`} />
      <PreviewNotice />

      <section aria-label="Souhrn" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Hypoglykémie nad cíl" value={hypo} tone={hypo ? "bad" : undefined} hint={`${plural(hypo)} s časem pod 3,9 mmol/l nebo nočními epizodami`} />
        <KpiCard label="Čas v rozmezí v cíli" value={`${atGoal} z ${rows.length}`} tone={atGoal < rows.length ? "warn" : "ok"} hint="podle cíle pacienta (70 %, starší 50 %)" />
        <KpiCard label="Průměrný TIR" value={pctTxt(meanTir)} hint="čas v rozmezí 3,9–10,0 mmol/l" />
        <KpiCard label="Pacienti se senzorem" value={rows.length} hint={`${rows.filter((r) => r.p.dx === "E10").length} s DM 1. typu, ${rows.filter((r) => r.p.dx === "E11").length} s DM 2. typu`} />
      </section>

      <div className="grid gap-7 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <section aria-labelledby="dm-wl" className="min-w-0 rounded-[var(--radius-card)] border border-line bg-white shadow-[var(--shadow-card)] p-5 md:p-6">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
            <h2 id="dm-wl" className="text-[1.15rem] font-semibold">Pacienti k posouzení ({clinical.length})</h2>
            <div className="flex flex-wrap gap-1 rounded-lg bg-surface p-1" role="group" aria-label="Filtr závažnosti">
              {([["all", "Vše", clinical.length], ["high", "Vysoká", high.length], ["medium", "Střední", medium.length]] as const).map(([k, l, n]) => (
                <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}
                  className={`min-h-10 rounded-md px-3 text-[0.9rem] ${filter === k ? "bg-white font-semibold text-foreground shadow-[0_0_0_1px_var(--line)]" : "text-muted hover:text-foreground"}`}>
                  {l} <span className="ml-1 tabular-nums">{n}</span>
                </button>
              ))}
            </div>
          </div>
          {shown ? (
            <ul className="divide-y divide-line">{shown.map((r) => <PatientItem key={r.p.id} r={r} only={["high", "medium"]} />)}</ul>
          ) : (
            <>
              {([["Vysoká závažnost", high], ["Střední závažnost", medium]] as const).map(([title, list]) => list.length > 0 && (
                <div key={title} className="mt-3">
                  <h3 className="border-b border-line pb-2 text-[0.92rem] font-semibold text-muted">{title} ({list.length} {plural(list.length)})</h3>
                  <ul className="divide-y divide-line">{list.map((r) => <PatientItem key={r.p.id} r={r} only={["high", "medium"]} />)}</ul>
                </div>
              ))}
              {technical.length > 0 && (
                <details className="group mt-5 rounded-lg border border-line bg-surface">
                  <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 font-semibold text-foreground [&::-webkit-details-marker]:hidden">
                    <ChevronRight aria-hidden="true" className="size-4 transition-transform group-open:rotate-90" />
                    Data ze senzoru ({technical.length})
                    <span className="font-normal text-muted">málo dat, senzor neposílá</span>
                  </summary>
                  <ul className="divide-y divide-line rounded-b-lg bg-white px-4">{technical.map((r) => <PatientItem key={r.p.id} r={r} only={["low"]} />)}</ul>
                </details>
              )}
            </>
          )}
        </section>

        <aside className="space-y-7" aria-label="Kohorta a zdroje dat">
          <Card title="Čas v rozmezí" description="Pacienti od nejnižšího TIR">
            <ul className="space-y-3" data-testid="dm-cohort">
              {[...rows].sort((a, b) => a.m.inRange - b.m.inRange).map((r) => (
                <li key={r.p.id}>
                  <p className="mb-1 flex items-baseline justify-between gap-2 text-[0.92rem]">
                    <Link href={`/diabetes/pacienti/${r.p.id}`} className="truncate font-medium hover:text-primary hover:underline">{r.p.name}</Link>
                    <span className={`font-semibold tabular-nums ${r.m.inRange >= TARGETS[r.p.targets].tir ? "text-foreground" : "text-warn"}`}>{pctTxt(r.m.inRange)}</span>
                  </p>
                  <TirBar m={r.m} height={8} />
                </li>
              ))}
            </ul>
          </Card>

          <Card title={<span className="inline-flex items-center gap-2"><Moon aria-hidden="true" className="size-[18px] text-primary" />Spánek a cukr</span>}
            description={`${both.length} z ${rows.length} pacientů sledujeme i ve spánkovém centru. Jeden pacient, jeden záznam, dva moduly.`}>
            <ul className="divide-y divide-line">
              {both.map((r) => (
                <li key={r.p.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0">
                    <Link href={`/diabetes/pacienti/${r.p.id}`} className="block truncate font-medium hover:text-primary hover:underline">{r.p.name}</Link>
                    <span className="block text-[0.85rem] text-muted"><StatusDot tone={r.p.sleep!.tone}>{r.p.sleep!.text}</StatusDot></span>
                  </span>
                  <Link href={`/pacienti/${r.p.id}`} onClick={() => rememberPurpose("sleep")} className="shrink-0 rounded-md px-2 py-1 text-[0.85rem] font-semibold text-primary hover:bg-primary-soft">Ve Spánku</Link>
                </li>
              ))}
            </ul>
          </Card>

          <Card title="Zdroje dat" description="Nový obor = konektor cloudu senzoru. Pacient, zprávy, NIS a ePoukaz zůstávají ze společného jádra.">
            <ul className="space-y-2 text-[0.95rem]">
              {clouds.map(([c, n]) => (
                <li key={c} className="flex items-center justify-between gap-2">
                  <StatusDot tone="info">{c}</StatusDot>
                  <span className="text-muted">{n} {plural(n)} · náhled</span>
                </li>
              ))}
            </ul>
          </Card>
        </aside>
      </div>
    </div>
  );
}
