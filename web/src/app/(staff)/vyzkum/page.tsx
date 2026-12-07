"use client";

// Výzkum a kohorty: filtrovaná kohorta (GET /analytics/cohort), srovnání s populací VoZP (GET /analytics/benchmark),
// hledání ve zprávách a odkaz na import výzkumných dat (REDCap CSV, Excel). Jen lékař, správce a demo.
import Link from "next/link";
import { useEffect, useState } from "react";
import { FileUp } from "@/components/icons";
import { AdherenceBadge, Button, Card, Empty, ErrorBox, Loading, PageHeader, SeverityBadge, linkButton } from "@/components/ui";
import { ReportSearch } from "@/components/report-search";
import { api, fmt } from "@/lib/api";
import { PatientName } from "@/lib/patient-names";
import type { PatientRow } from "@/lib/types";

type Benchmark = {
  source: string; today: string;
  comparison: { label: string; center: number | null; vozp: number | null; unit: string; note: string | null }[];
};
const SEV: [string, string][] = [["mild", "lehká"], ["moderate", "střední"], ["severe", "těžká"], ["none", "bez OSA"]];
const EMPTY = { ahi_min: "", ahi_max: "", adherence_min: "", adherence_max: "", age_min: "", age_max: "", on_pap: "" };

function Num({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-[0.85rem] font-semibold">{label}</label>
      <input id={id} type="number" inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} className="h-11 w-28 rounded-md border border-line bg-white px-3 text-[16px]" />
    </div>
  );
}

export default function ResearchPage() {
  const [f, setF] = useState(EMPTY);
  const [sev, setSev] = useState<string[]>([]);
  const [rows, setRows] = useState<PatientRow[] | null>(null);
  const [bench, setBench] = useState<Benchmark | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load(filters = f, severities = sev) {
    setBusy(true); setError(null);
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(filters)) if (v !== "") p.set(k, v);
    if (severities.length) p.set("severity", severities.join(","));
    try { setRows(await api<PatientRow[]>(`/analytics/cohort?${p}`)); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }
  useEffect(() => {
    api<PatientRow[]>("/analytics/cohort").then(setRows).catch((e: Error) => setError(e.message));
    api<Benchmark>("/analytics/benchmark").then(setBench).catch(() => setBench(null));
  }, []);

  const set = (k: keyof typeof EMPTY) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const toggle = (s: string) => setSev((x) => (x.includes(s) ? x.filter((y) => y !== s) : [...x, s]));
  const reset = () => { setF(EMPTY); setSev([]); void load(EMPTY, []); };

  return (
    <div className="space-y-6">
      <PageHeader title="Výzkum a kohorty" sub="Výběr pacientů podle parametrů, srovnání centra s populací VoZP a hledání ve zprávách."
        actions={<Link href="/import" className={linkButton("secondary")}><FileUp aria-hidden="true" className="size-4" />Import výzkumných dat (REDCap, Excel)</Link>} />
      <ErrorBox error={error} />

      <Card title="Kohorta" description="Pacient bez hodnoty filtrovaného údaje (např. bez PAP) filtrem neprojde.">
        <form onSubmit={(e) => { e.preventDefault(); void load(); }} className="space-y-4">
          <div className="flex flex-wrap items-end gap-4">
            <Num id="ahi-min" label="AHI od" value={f.ahi_min} onChange={set("ahi_min")} />
            <Num id="ahi-max" label="AHI do" value={f.ahi_max} onChange={set("ahi_max")} />
            <Num id="adh-min" label="Adherence od (%)" value={f.adherence_min} onChange={set("adherence_min")} />
            <Num id="adh-max" label="Adherence do (%)" value={f.adherence_max} onChange={set("adherence_max")} />
            <Num id="age-min" label="Věk od" value={f.age_min} onChange={set("age_min")} />
            <Num id="age-max" label="Věk do" value={f.age_max} onChange={set("age_max")} />
            <div className="flex flex-col gap-1">
              <label htmlFor="on-pap" className="text-[0.85rem] font-semibold">PAP terapie</label>
              <select id="on-pap" value={f.on_pap} onChange={(e) => set("on_pap")(e.target.value)} className="h-11 rounded-md border border-line bg-white px-3 text-[16px]">
                <option value="">všichni</option><option value="true">na PAP</option><option value="false">bez PAP</option>
              </select>
            </div>
          </div>
          <fieldset className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <legend className="sr-only">Tíže OSA</legend>
            <span className="text-[0.85rem] font-semibold">Tíže OSA</span>
            {SEV.map(([k, l]) => (
              <label key={k} className="flex min-h-11 items-center gap-2 text-[0.95rem]">
                <input type="checkbox" checked={sev.includes(k)} onChange={() => toggle(k)} className="size-4" />{l}
              </label>
            ))}
          </fieldset>
          <div className="flex gap-2">
            <Button type="submit" disabled={busy}>Filtrovat</Button>
            <Button variant="ghost" onClick={reset}>Zrušit filtry</Button>
          </div>
        </form>

        <div className="mt-5">
          {!rows ? (error ? null : <Loading />) : rows.length === 0 ? <Empty>Filtru neodpovídá žádný pacient.</Empty> : (
            <>
              <p className="mb-2 text-[0.92rem] text-muted" aria-live="polite">Nalezeno pacientů: <strong className="text-foreground">{rows.length}</strong></p>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[40rem] text-left text-[0.95rem]">
                  <thead><tr className="border-b border-line text-[0.85rem] text-muted">
                    <th className="py-2 pr-3 font-semibold">Pacient</th><th className="pr-3 font-semibold">Věk</th><th className="pr-3 font-semibold">Diagnóza</th>
                    <th className="pr-3 font-semibold">AHI diag.</th><th className="pr-3 font-semibold">Tíže</th><th className="pr-3 font-semibold">Adherence</th>
                  </tr></thead>
                  <tbody className="divide-y divide-line">
                    {rows.map((r) => (
                      <tr key={r.id}>
                        <td className="py-2 pr-3"><Link href={`/pacienti/${r.id}`} className="font-semibold text-primary hover:underline"><PatientName id={r.id} display={r.display} /></Link></td>
                        <td className="pr-3 tabular-nums">{r.age ?? "–"}</td>
                        <td className="pr-3">{r.dg?.code ?? "–"}</td>
                        <td className="pr-3 tabular-nums">{fmt(r.ahi_diag)}</td>
                        <td className="pr-3"><SeverityBadge s={r.severity} /></td>
                        <td className="pr-3">{r.on_pap ? <AdherenceBadge c={r.adherence_category} pct={r.adherence_30d_pct} /> : <span className="text-muted">bez PAP</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </Card>

      <Card title="Srovnání centra s populací VoZP" description={bench ? `${bench.source}, stav k ${bench.today}` : undefined}>
        {!bench ? <Loading /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[32rem] text-left text-[0.95rem]">
              <thead><tr className="border-b border-line text-[0.85rem] text-muted">
                <th className="py-2 pr-3 font-semibold">Ukazatel</th><th className="pr-3 text-right font-semibold">Centrum</th><th className="pr-3 text-right font-semibold">VoZP</th>
              </tr></thead>
              <tbody className="divide-y divide-line">
                {bench.comparison.map((c) => (
                  <tr key={c.label}>
                    <td className="py-2 pr-3">{c.label}{c.note && <span className="block text-[0.82rem] text-muted">{c.note}</span>}</td>
                    <td className="pr-3 text-right font-semibold tabular-nums">{c.center === null ? "údaj chybí" : `${fmt(c.center)} ${c.unit}`.trim()}</td>
                    <td className="pr-3 text-right tabular-nums">{c.vozp === null || c.vozp === undefined ? "údaj chybí" : `${fmt(c.vozp)} ${c.unit}`.trim()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <ReportSearch />
    </div>
  );
}
