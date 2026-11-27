"use client";

// Detail pacienta (issue #35): přehled, efektivita léčby (AHI, užití PAP, heatmapa), časová osa, přístroj a nároky.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AhiChart, UsageBars, UsageHeatmap } from "@/components/charts";
import { Card, MISSING, SeverityChip, Stat } from "@/components/ui";
import {
  getDetail, getNightly, getObservations, getPapSummary, getTimeline,
  type Detail, type Night, type Obs, type PapSummary, type TimelineItem,
} from "@/lib/api";
import { ALERT_TITLE } from "@/lib/patients";
import { createReport } from "@/lib/reports";

type Bundle = {
  detail: Detail | null; timeline: TimelineItem[] | null; obs: Record<string, Obs[]> | null;
  nights: Night[] | null; pap: PapSummary | null; source: string;
};

const KIND: Record<string, string> = {
  visit: "Návštěva", diagnostics: "Diagnostika", titration: "Titrace", device: "Přístroj", questionnaire: "Dotazník", alert: "Varování",
};
const ENT: Record<string, string> = { maska: "Maska", filtry: "Filtry", hadice: "Hadice", zvlhcovac: "Zvlhčovač" };
const OSA: Record<string, string> = { mild: "lehká", moderate: "střední", severe: "těžká" };
const ESS_BAND = (s: number) => (s <= 5 ? "nižší normální" : s <= 10 ? "vyšší normální" : s <= 12 ? "lehká" : s <= 15 ? "střední" : "těžká");

export function PatientDetail({ id }: { id: string }) {
  const [b, setB] = useState<Bundle | null>(null);
  const router = useRouter();
  const [reportErr, setReportErr] = useState(false);

  useEffect(() => {
    let alive = true;
    Promise.all([getDetail(id), getTimeline(id), getObservations(id), getNightly(id), getPapSummary(id)]).then(
      ([d, t, o, n, p]) => {
        if (alive) setB({ detail: d.data, timeline: t.data, obs: o.data, nights: n.data, pap: p.data, source: d.source });
      },
    );
    return () => { alive = false; };
  }, [id]);

  if (!b) return <main className="p-9 text-[#4B6468]">Načítám pacienta…</main>;
  const d = b.detail;
  if (!d) {
    return (
      <main className="flex flex-col gap-3 p-9">
        <Link href="/pacienti" className="text-sm font-semibold text-[#0A5B63]">← Pacienti</Link>
        <h1 className="text-2xl font-bold">{id}</h1>
        <p className="text-[#4B6468]">Detail není dostupný: backend neodpovídá a vzorová data existují jen pro S001, S002 a S011.</p>
      </main>
    );
  }

  // Bez observací AHI složíme křivku z nočních dat PAP (+ diagnostická hodnota), ať graf není prázdný.
  const fromNights: Obs[] = (b.nights ?? [])
    .filter((n) => n.ahi !== null)
    .map((n) => ({ date: n.date, value: n.ahi as number, unit: "/h", source: "PAP" }));
  const ahiPoints = (b.obs?.ahi?.length ? b.obs.ahi : fromNights).slice().sort((x, y) => x.date.localeCompare(y.date));
  const ess = b.obs?.["ess-total"]?.slice(-1)[0]?.value ?? d.ess_last;
  const adh = b.pap?.pct_ge4h ?? d.adherence_30d_pct;

  return (
    <main className="flex flex-col gap-5 p-5 md:p-9">
      <div>
        <Link href="/pacienti" className="text-sm font-semibold text-[#0A5B63] hover:underline">← Pacienti</Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-[28px] font-bold tracking-tight">{d.display}</h1>
            <p className="mt-1 text-[15px] text-[#4B6468]">
              {d.dg.code} · {d.dg.text}{d.severity ? ` · tíže ${OSA[d.severity] ?? d.severity}` : ""}
              {b.source === "mock" && " · vzorová data"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                const rid = await createReport(id, b.pap || d.on_pap ? "ambulantni-kontrola-pap" : "pg");
                if (rid) router.push(`/pacienti/${id}/zprava/${rid}`); else setReportErr(true);
              }}
              className="h-10 rounded-xl bg-[#0E7C86] px-4 text-sm font-semibold text-white hover:bg-[#0A5B63]"
            >Navrhnout zprávu</button>
            {reportErr && <span role="alert" className="text-sm text-[#9B1C12]">Zprávu nejde vytvořit (backend neodpovídá).</span>}
            {d.alerts.map((a) => (
              <span key={a.code} className="flex items-center gap-2 rounded-xl border border-[#DCE7E8] bg-white px-3 py-1.5 text-sm">
                <SeverityChip severity={a.severity} />{ALERT_TITLE[a.code] ?? a.code}
              </span>
            ))}
            {d.alerts.length === 0 && <span className="rounded-xl bg-[#E4F3EA] px-3 py-1.5 text-sm font-semibold text-[#1B6B3A]">Bez varování</span>}
          </div>
        </div>
      </div>

      <section aria-label="Klíčové hodnoty" className="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-4">
        <Stat label="AHI diagnostika → nyní" value={`${d.ahi_diag ?? "–"} → ${d.ahi_residual ?? "–"}`} note="událostí za hodinu" tone={d.ahi_residual !== null && d.ahi_residual > 5 ? "text-[#B42318]" : "text-[#1B6B3A]"} />
        <Stat label="ESS (spavost)" value={ess ?? "–"} note={ess != null ? ESS_BAND(ess) : "údaj chybí"} />
        <Stat label="Adherence 30 d" value={adh != null ? `${Math.round(adh)} %` : "–"} note={b.pap ? `${b.pap.nights_ge4h} z ${b.pap.nights_total} nocí ≥ 4 h` : d.on_pap ? "údaj chybí" : "bez PAP"} tone={d.adherence_category === "poor" ? "text-[#B42318]" : d.adherence_category === "risk" ? "text-[#8A5200]" : "text-[#1B6B3A]"} />
        <Stat label="BMI" value={d.anthropometry?.bmi ?? "–"} note={d.anthropometry?.date ? `měřeno ${d.anthropometry.date}` : "údaj chybí"} />
      </section>

      <div className="flex flex-wrap items-start gap-5">
        <div className="flex min-w-0 flex-[999_1_480px] flex-col gap-5">
          <Card title="Efektivita léčby: AHI v čase">
            {ahiPoints.length ? <AhiChart points={ahiPoints} /> : <p>{MISSING}</p>}
          </Card>
          <Card title="Užití PAP po nocích">
            {b.nights?.length ? (
              <>
                <UsageBars nights={b.nights.slice(-60)} />
                <h3 className="mb-1 mt-4 text-sm font-semibold">Heatmapa užívání ({b.nights.length} nocí)</h3>
                <UsageHeatmap nights={b.nights} />
                <p className="mt-2 text-xs text-[#4B6468]">Tmavě zelená ≥ 6 h · zelená ≥ 4 h · oranžová &lt; 4 h · červená bez užití.</p>
              </>
            ) : <p>{MISSING}{d.on_pap ? " (noční data z cloudu nejsou k dispozici)" : ""}</p>}
          </Card>
          <Card title="Časová osa">
            {b.timeline?.length ? (
              <ol className="flex flex-col">
                {b.timeline.map((t, i) => (
                  <li key={`${t.date}-${i}`} className="flex gap-4 border-t border-[#E5EEEE] py-3 first:border-0">
                    <time className="w-24 shrink-0 text-sm text-[#4B6468]">{t.date}</time>
                    <div>
                      <div className="text-[15px] font-semibold">{t.title.replace(/^Varování: (\w+)$/, (_m, c: string) => `Varování: ${ALERT_TITLE[c] ?? c}`)} <span className="ml-1 rounded-full bg-[#EAF1F1] px-2 py-0.5 text-xs font-medium text-[#4B6468]">{KIND[t.kind] ?? t.kind}</span></div>
                      {t.summary && <div className="text-sm text-[#4B6468]">{t.summary}</div>}
                    </div>
                  </li>
                ))}
              </ol>
            ) : <p>{MISSING}</p>}
          </Card>
        </div>

        <aside className="flex min-w-0 flex-1 basis-72 flex-col gap-5">
          <Card title="PAP přístroj">
            {d.device ? (
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                <dt className="text-[#4B6468]">Model</dt><dd className="font-semibold">{d.device.manufacturer} {d.device.model}</dd>
                <dt className="text-[#4B6468]">Režim</dt><dd>{d.device.mode ?? "–"}</dd>
                <dt className="text-[#4B6468]">Výdej</dt><dd>{d.device.issued ?? "–"}</dd>
                {Object.entries(d.device.settings ?? {}).map(([k, v]) => (<><dt key={`k${k}`} className="text-[#4B6468]">{k}</dt><dd key={`v${k}`}>{v}</dd></>))}
                {b.pap && (<><dt className="text-[#4B6468]">Únik P95</dt><dd>{b.pap.leak_p95_l_min ?? "–"} l/min</dd><dt className="text-[#4B6468]">Tlak (medián)</dt><dd>{b.pap.pressure_median_cmh2o ?? "–"} cm H₂O</dd></>)}
              </dl>
            ) : <p>{MISSING}</p>}
            {(b.pap?.vzp_code ?? d.vzp_code) && (
              <p className="mt-3 rounded-lg bg-[#F2F6F6] p-2.5 text-xs text-[#4B6468]">Signální kód VZP <strong>{(b.pap?.vzp_code ?? d.vzp_code)!.code}</strong>: {(b.pap?.vzp_code ?? d.vzp_code)!.text}</p>
            )}
          </Card>
          <Card title="Nároky na komponenty">
            {d.entitlements ? (
              <ul className="flex flex-col gap-2 text-sm">
                {Object.entries(d.entitlements).map(([k, v]) => (
                  <li key={k} className="flex items-center justify-between gap-3 border-t border-[#E5EEEE] pt-2 first:border-0 first:pt-0">
                    <span className="font-medium">{ENT[k] ?? k}</span>
                    {v.entitled_now ? <span className="rounded-full bg-[#E8F0F9] px-2.5 py-0.5 text-xs font-bold text-[#244C75]">nárok nyní</span> : <span className="text-[#4B6468]">od {v.due ?? "–"}</span>}
                  </li>
                ))}
              </ul>
            ) : <p>{MISSING}</p>}
          </Card>
          <Card title="Diagnózy a komorbidity">
            {d.conditions.length ? (
              <ul className="flex flex-col gap-2 text-sm">
                {d.conditions.map((c) => (
                  <li key={c.code + c.text} className="border-t border-[#E5EEEE] pt-2 first:border-0 first:pt-0">
                    <span className="font-semibold">{c.code}</span> · {c.text}
                    {c.note && <div className="text-xs text-[#4B6468]">{c.note}</div>}
                  </li>
                ))}
              </ul>
            ) : <p>{MISSING}</p>}
          </Card>
        </aside>
      </div>
    </main>
  );
}
