"use client";

// Výzkum (issue #41): přehled kohorty, filtr kohorty, srovnání s populací VoZP, pseudonymizovaný export CSV.
// Filtr běží nad PatientRow (stejný tvar jako GET /analytics/cohort); data VoZP jsou orientační agregáty (docs/15).
import { useEffect, useMemo, useState } from "react";
import { Card, Kpi } from "@/components/ui";
import { ReportSearch } from "@/components/insights";
import { api } from "@/lib/api";
import type { PatientRow } from "@/lib/types";
import vozp from "@/mock/vozp.json";

const OSA: Record<string, string> = { mild: "lehká", moderate: "střední", severe: "těžká" };
const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);

function Bar({ label, ours, theirs, note }: { label: string; ours: number; theirs: number; note: string }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="text-[15px] font-semibold">{label}</div>
      {[["Naše centrum", ours, "#0E7C86"], ["Populace VoZP", theirs, "#8B93FF"]].map(([n, v, c]) => (
        <div key={n as string} className="flex items-center gap-3 text-sm">
          <span className="w-32 shrink-0 text-muted">{n as string}</span>
          <div className="h-5 flex-1 rounded bg-primary-soft"><div className="h-5 rounded" style={{ width: `${Math.min(v as number, 100)}%`, background: c as string }} /></div>
          <span className="w-12 text-right font-bold">{v as number} %</span>
        </div>
      ))}
      <p className="text-xs text-muted">{note}</p>
    </div>
  );
}

export default function ResearchPage() {
  const [rows, setRows] = useState<PatientRow[] | null>(null);
  const [ahiMin, setAhiMin] = useState("");
  const [adhMax, setAdhMax] = useState("");
  const [ageMin, setAgeMin] = useState("");
  const [ageMax, setAgeMax] = useState("");

  useEffect(() => { api<PatientRow[]>("/patients").then(setRows).catch(() => setRows([])); }, []);

  const cohort = useMemo(() => {
    const n = (s: string) => (s.trim() === "" ? null : Number(s.replace(",", ".")));
    const [a, d, lo, hi] = [n(ahiMin), n(adhMax), n(ageMin), n(ageMax)];
    return (rows ?? []).filter((p) =>
      (a === null || (p.ahi_diag ?? -1) >= a) && (d === null || (p.adherence_30d_pct !== null && p.adherence_30d_pct <= d)) &&
      (lo === null || (p.age !== null && p.age >= lo)) && (hi === null || (p.age !== null && p.age <= hi)));
  }, [rows, ahiMin, adhMax, ageMin, ageMax]);

  const all = rows ?? [];
  const onPap = all.filter((p) => p.on_pap);
  const good = onPap.filter((p) => p.adherence_category === "good").length;
  const poor = onPap.filter((p) => p.adherence_category === "poor").length;
  const sev = ["mild", "moderate", "severe"].map((k) => ({ k, n: all.filter((p) => p.severity === k).length }));
  const essDeltas = all.map((p) => p.ess_delta).filter((x): x is number => x !== null);
  const essMean = essDeltas.length ? (essDeltas.reduce((s, x) => s + x, 0) / essDeltas.length).toFixed(1) : null;

  function exportCsv() {
    const head = ["id", "pohlavi", "vek", "tize_osa", "ahi_diag", "ahi_rez", "ess", "pap", "adherence_30d_pct"];
    const lines = cohort.map((p) => [p.id, p.sex, p.age, p.severity ?? "", p.ahi_diag ?? "", p.ahi_residual ?? "", p.ess_last ?? "", p.on_pap ? 1 : 0, p.adherence_30d_pct ?? ""].join(";"));
    const blob = new Blob(["﻿" + [head.join(";"), ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "somnoflow-kohorta-pseudonymizovano.csv"; a.click();
    URL.revokeObjectURL(a.href);
  }

  const field = (label: string, v: string, set: (s: string) => void, ph: string) => (
    <label className="flex flex-col gap-1 text-xs font-semibold text-muted">{label}
      <input inputMode="decimal" value={v} onChange={(e) => set(e.target.value)} placeholder={ph} className="h-10 w-28 rounded-lg border border-line bg-white px-2.5 text-[15px] font-normal text-foreground" />
    </label>
  );

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="text-[28px] font-bold tracking-tight">Výzkum a kohorty</h1>
        <p className="mt-1 max-w-3xl text-[15px] text-muted">Přehled populace centra, filtr kohorty, orientační srovnání s populací VoZP a pseudonymizovaný export bez jmen a rodných čísel.</p>
      </header>

      <section aria-label="Přehled" className="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-4">
        <Kpi label="Pacientů" value={all.length || "–"} />
        <Kpi label="Na PAP" value={onPap.length || "–"} hint={all.length ? `${pct(onPap.length, all.length)} % pacientů` : ""} />
        <Kpi label="Dobrá adherence" value={onPap.length ? `${pct(good, onPap.length)} %` : "–"} hint={`${good} z ${onPap.length} na PAP`} tone="good" />
        <Kpi label="Změna ESS (průměr)" value={essMean ?? "–"} hint={essMean ? `u ${essDeltas.length} pacientů s opakovaným dotazníkem` : "údaj chybí"} />
      </section>

      <div className="flex flex-wrap items-start gap-5">
        <Card title="Tíže OSA v kohortě" className="flex-1 basis-72">
          <ul className="flex flex-col gap-2.5">
            {sev.map(({ k, n }) => (
              <li key={k} className="flex items-center gap-3 text-sm">
                <span className="w-16 text-muted">{OSA[k]}</span>
                <div className="h-5 flex-1 rounded bg-primary-soft"><div className="h-5 rounded bg-primary" style={{ width: `${pct(n, all.length)}%` }} /></div>
                <span className="w-8 text-right font-bold">{n}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Naše centrum vs. populace VoZP" className="flex-[2_1_480px]">
          <div className="flex flex-col gap-5">
            <Bar label="Riziko přerušení terapie" ours={pct(poor, onPap.length)} theirs={Math.round(vozp.bez_aktivity_rok2_pct)}
              note="U VoZP proxy: bez příslušenství i telemetrie ve 2. roce (393 z 1 315). U nás nedostatečná adherence. Číslo VoZP je ukazatel, ne přesná míra." />
            <dl className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-3 text-sm">
              {[[`${vozp.s_pristrojem_pct} %`, "diagnostikovaných má přístroj"], [`${vozp.dny_k_pristroji_median} dní`, "medián od diagnostiky k přístroji"], [`${vozp.telemetrie_mezi_pristrojovymi_pct} %`, "pacientů s přístrojem mělo telemetrii (25268)"]].map(([v, l]) => (
                <div key={l} className="rounded-xl bg-surface p-3"><dd className="text-xl font-bold">{v}</dd><dt className="text-xs text-muted">{l} (VoZP)</dt></div>
              ))}
            </dl>
          </div>
          <p className="mt-4 text-xs text-muted">VoZP je mladší a mužská populace (Ø {vozp.vek_prumer} let, {vozp.muzi_pct} % mužů), FN Brno má Ø 60 let. Zdroj: docs/15.</p>
        </Card>
      </div>

      <ReportSearch />

      <Card title="Kohorta">
        <div className="flex flex-wrap items-end gap-3">
          {field("AHI diag. od", ahiMin, setAhiMin, "např. 30")}
          {field("Adherence do (%)", adhMax, setAdhMax, "např. 70")}
          {field("Věk od", ageMin, setAgeMin, "")}
          {field("Věk do", ageMax, setAgeMax, "")}
          <p className="ml-auto text-[15px] font-semibold" aria-live="polite">{cohort.length} z {all.length} pacientů</p>
          <button type="button" onClick={exportCsv} disabled={cohort.length === 0} className="h-10 rounded-xl bg-primary px-4 text-sm font-semibold text-white hover:bg-[#16304f] disabled:opacity-40">Export CSV (pseudonymizovaný)</button>
        </div>
        <div tabIndex={0} role="region" aria-label="Tabulka kohorty" className="mt-4 max-h-96 overflow-auto rounded-xl border border-line">
          <table className="w-full min-w-[560px] border-collapse text-sm">
            <thead className="sticky top-0 bg-surface text-left text-xs uppercase tracking-wider text-muted">
              <tr>{["Pacient", "Tíže", "AHI diag.", "ESS", "Adherence"].map((h) => <th key={h} className="px-3 py-2 font-semibold">{h}</th>)}</tr>
            </thead>
            <tbody>
              {cohort.map((p) => (
                <tr key={p.id} className="border-t border-line">
                  <td className="px-3 py-2 font-semibold">{p.display}</td>
                  <td className="px-3 py-2">{p.severity ? OSA[p.severity] : "údaj chybí"}</td>
                  <td className="px-3 py-2">{p.ahi_diag ?? "–"}</td>
                  <td className="px-3 py-2">{p.ess_last ?? "–"}</td>
                  <td className="px-3 py-2">{p.adherence_30d_pct !== null ? `${Math.round(p.adherence_30d_pct)} %` : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
