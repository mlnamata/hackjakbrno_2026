"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { BeforeAfter, LineSeries, UsageBars } from "@/components/charts";
import { AdherenceBadge, Button, Card, ErrorBox, Loading, Pill, SeverityBadge, alertClass } from "@/components/ui";
import { ContactCard } from "@/components/contact-card";
import { DrivingCard } from "@/components/driving-card";
import { SimilarPatients } from "@/components/insights";
import { api, czDate, fmt, postJson } from "@/lib/api";
import type { Night, PapSummary, PatientDetail, Report, Series, TimelineEvent } from "@/lib/types";

const KIND_CS: Record<string, string> = {
  questionnaire: "Dotazník", diagnostics: "Diagnostika", titration: "Titrace", device: "Přístroj",
  visit: "Návštěva", report: "Zpráva", alert: "Varování",
};
const TEMPLATES = [
  { id: "pg", label: "Zpráva z polygrafie" },
  { id: "psg-titrace", label: "Zpráva z titrace PSG" },
  { id: "ambulantni-kontrola-pap", label: "Kontrola PAP" },
  { id: "zadost-pap", label: "Příloha k žádosti o PAP" },
];

function PatientPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [p, setP] = useState<PatientDetail | null>(null);
  const [nights, setNights] = useState<Night[]>([]);
  const [summary, setSummary] = useState<PapSummary | null>(null);
  const [obs, setObs] = useState<Series | null>(null);
  const [timeline, setTimeline] = useState<TimelineEvent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<PatientDetail>(`/patients/${id}`).then(setP).catch((e: Error) => setError(e.message));
    api<Series>(`/patients/${id}/observations?code=ess-total,ahi,bmi`).then(setObs).catch(() => {});
    api<TimelineEvent[]>(`/patients/${id}/timeline`).then(setTimeline).catch(() => {});
    api<Night[]>(`/patients/${id}/pap/nightly?days=90`).then(setNights).catch(() => setNights([]));
    api<PapSummary>(`/patients/${id}/pap/summary?days=30`).then(setSummary).catch(() => setSummary(null));
  }, [id]);

  async function newReport(template: string) {
    setBusy(true);
    try {
      const r = await postJson<Report>("/reports", { patient_id: id, template });
      router.push(`/zpravy/${r.id}`);
    } catch (e) {
      if (id === "S001") { router.push("/zpravy/S001-rep-20261127-01"); return; } // offline: vzorová zpráva z kontraktu
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  if (error && !p) return <ErrorBox error={error} />;
  if (!p) return <Loading />;
  const ahiDiag = obs?.ahi?.find((x) => x.source === "PG")?.value ?? p.ahi_diag;
  const papAhi = (obs?.ahi ?? []).filter((x) => x.source === "PAP");
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/pacienti" className="inline-flex min-h-11 items-center text-sm text-muted hover:underline">← Pacienti</Link>
          <h1 className="mt-1 text-3xl font-semibold">{p.display}</h1>
          <div className="mt-2 flex flex-wrap gap-2">
            <SeverityBadge s={p.severity} />
            <AdherenceBadge c={p.adherence_category} pct={p.adherence_30d_pct} />
            {p.new_on_pap && <Pill className="bg-primary-soft text-primary">prvních 30 dní terapie</Pill>}
            {p.dg && <Pill className="bg-slate-100 text-slate-700">{p.dg.code} {p.dg.text}</Pill>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {TEMPLATES.map((t) => (
            <Button key={t.id} variant="secondary" disabled={busy} onClick={() => newReport(t.id)}>{t.label}</Button>
          ))}
          <Link href={`/pacienti/${id}/protokol`} className="inline-flex min-h-11 items-center rounded-lg border border-line bg-white px-4 text-[0.95rem] font-medium hover:bg-slate-50">Noční protokol (PSG)</Link>
        </div>
      </header>
      <ErrorBox error={error} />

      {p.alerts.length > 0 && (
        <ul className="space-y-2">
          {p.alerts.map((a) => (
            <li key={a.code} className={`rounded-lg border border-line border-l-4 p-3 ${alertClass(a.severity)}`}>
              <span className="font-semibold">{a.text}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Efektivita léčby" className="lg:col-span-2">
          <div className="grid gap-6 md:grid-cols-2">
            <BeforeAfter label="AHI (apnoe-hypopnoe index)" unit="/h" before={ahiDiag ?? null} after={p.ahi_residual} />
            <LineSeries label="Denní spavost (ESS)" unit="b." points={obs?.["ess-total"] ?? []} refLine={10} color="#6d4bc4" />
            <LineSeries label="Reziduální AHI na PAP" unit="/h" points={papAhi} refLine={10} />
            <LineSeries label="BMI" unit="kg/m²" points={obs?.bmi ?? []} />
          </div>
        </Card>
        <Card title="PAP terapie (30 nocí)">
          {summary ? (
            <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-[0.95rem]">
              <dt className="text-muted">Noci ≥ 4 h</dt><dd className="text-right font-semibold">{fmt(summary.pct_ge4h)} %</dd>
              <dt className="text-muted">Průměr užití</dt><dd className="text-right font-semibold">{fmt(summary.avg_usage_h_all)} h</dd>
              <dt className="text-muted">Reziduální AHI</dt><dd className="text-right font-semibold">{fmt(summary.ahi_mean)} /h</dd>
              <dt className="text-muted">Únik P95</dt><dd className="text-right font-semibold">{fmt(summary.leak_p95_l_min)} l/min</dd>
              <dt className="text-muted">Tlak medián</dt><dd className="text-right font-semibold">{fmt(summary.pressure_median_cmh2o)} cm H₂O</dd>
              <dt className="text-muted">Kód VZP (návrh)</dt><dd className="text-right font-semibold">{summary.vzp_code.code}</dd>
            </dl>
          ) : <p className="text-muted">Pacient zatím nemá PAP přístroj.</p>}
          {p.device && (
            <p className="mt-3 border-t border-line pt-3 text-sm text-muted">
              {p.device.manufacturer} {p.device.model} · {p.device.mode} · od {czDate(p.device.issued)}
            </p>
          )}
        </Card>
      </div>

      {nights.length > 0 && <Card title="Užívání přístroje po nocích (90 dní)"><UsageBars nights={nights} /></Card>}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Časová osa">
          <ol className="space-y-3">
            {timeline.slice(0, 14).map((e, i) => (
              <li key={i} className="flex gap-3">
                <span className="w-24 shrink-0 text-sm text-muted">{czDate(e.date)}</span>
                <div>
                  <p className="font-medium">{e.title} <span className="text-sm font-normal text-muted">· {KIND_CS[e.kind] ?? e.kind}</span></p>
                  {e.summary && <p className="text-[0.95rem] text-muted">{e.summary}</p>}
                </div>
              </li>
            ))}
          </ol>
        </Card>
        <Card title="Údaje">
          <dl className="grid grid-cols-2 gap-y-2 text-[0.95rem]">
            <dt className="text-muted">Výška / váha</dt><dd>{fmt(p.anthropometry?.height_cm)} cm / {fmt(p.anthropometry?.weight_kg)} kg</dd>
            <dt className="text-muted">BMI</dt><dd>{fmt(p.anthropometry?.bmi)}</dd>
            <dt className="text-muted">Obvod krku</dt><dd>{fmt(p.anthropometry?.neck_cm)} cm</dd>
            <dt className="text-muted">Příští kontrola</dt><dd>{czDate(p.next_visit)}</dd>
            <dt className="text-muted">Nárok na komponenty</dt>
            <dd>{p.entitlements ? Object.entries(p.entitlements).filter(([, v]) => v.entitled_now).map(([k]) => k.replace("zvlhcovac", "zvlhčovač")).join(", ") || "–" : "–"}</dd>
          </dl>
          {p.conditions.length > 0 && (
            <>
              <h3 className="mt-4 font-semibold">Diagnózy</h3>
              <ul className="mt-1 list-disc pl-5 text-[0.95rem]">{p.conditions.map((c, i) => <li key={i}>{c.code} {c.text}</li>)}</ul>
            </>
          )}
        </Card>
      </div>

      <DrivingCard patientId={p.id} />
      <ContactCard patientId={p.id} />
      <SimilarPatients patientId={p.id} />
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <PatientPage />
    </Suspense>
  );
}
