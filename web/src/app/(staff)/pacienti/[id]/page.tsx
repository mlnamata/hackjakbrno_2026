"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { BeforeAfter, LineSeries, UsageBars } from "@/components/charts";
import { AdherenceBadge, Button, Card, ErrorBox, KpiCard, Loading, NightStrip, Pill, SeverityBadge, alertClass, linkButton } from "@/components/ui";
import { alertLabel } from "@/lib/labels";
import { ChevronLeft, FilePenLine, UserRound } from "lucide-react";
import { ContactCard } from "@/components/contact-card";
import { PatientQuestionnaires } from "@/components/patient-questionnaires";
import { PatientFollowup } from "@/components/patient-followup";
import { ModuleCards } from "@/components/module-cards";
import { PatientAppCard } from "@/components/patient-app-card";
import { PatientDiary } from "@/components/patient-diary";
import { PatientNotes } from "@/components/patient-notes";
import { InsuranceExport } from "@/components/insurance-export";
import { DrivingCard } from "@/components/driving-card";
import { PapPlanCard } from "@/components/pap-plan";
import { PatientEmailCard, PatientOrdersCard, PatientPsgProtocols } from "@/components/patient-extras";
import { SimilarPatients } from "@/components/insights";
import { api, czDate, fmt, postJson } from "@/lib/api";
import type { Night, PapSummary, PatientDetail, Report, Series, TimelineEvent } from "@/lib/types";

const KIND_CS: Record<string, string> = {
  questionnaire: "Dotazník", diagnostics: "Diagnostika", titration: "Titrace", device: "Přístroj",
  visit: "Návštěva", report: "Zpráva", alert: "Varování",
};
// Název události bez interních kódů: „Varování: non_use“ → „Nepoužívá přístroj“, „Titrace pap (psg)“ → „Titrace PAP (PSG)“.
const tlTitle = (e: TimelineEvent) => {
  const m = e.title.match(/^Varování: (\w+)$/);
  if (m) return alertLabel(m[1]);
  return e.title.replace(/\b(pap|psg|pg|ess|cpap|apap|bipap|niv)\b/gi, (w) => w.toUpperCase());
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
    api<PatientDetail>(`/patients/${id}`).then((d) => {
      setP(d);
      if (!d.on_pap) return; // pacient bez PAP (např. modul NIV): spánková data z přístroje nemá, nevoláme je
      api<Night[]>(`/patients/${id}/pap/nightly?days=90`).then(setNights).catch(() => setNights([]));
      api<PapSummary>(`/patients/${id}/pap/summary?days=30`).then(setSummary).catch(() => setSummary(null));
    }).catch((e: Error) => setError(e.message));
    api<Series>(`/patients/${id}/observations?code=ess-total,ahi,bmi`).then(setObs).catch(() => {});
    api<TimelineEvent[]>(`/patients/${id}/timeline`).then(setTimeline).catch(() => {});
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
  const last30 = nights.slice(-30);
  // spánkový modul (dg G47.3 nebo PAP); pacienti jiných modulů (NIV…) nevidí spánkové zprávy a ukazatele (docs/30)
  const sleep = !!p.dg || p.on_pap;
  const essPts = obs?.["ess-total"] ?? [];

  return (
    <div className="space-y-6">
      <header className="space-y-5">
        <div>
          <Link href="/pacienti" className="inline-flex min-h-10 items-center gap-1 text-[0.92rem] font-semibold text-primary hover:underline">
            <ChevronLeft aria-hidden="true" className="size-4" />Pacienti
          </Link>
          {/* Hlavička pacienta (docs/24 §9): kdo to je, tíže, adherence a noční pás na jednom místě */}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-8 gap-y-5 rounded-[var(--radius-card)] border border-line bg-white p-5 shadow-[var(--shadow-card)] md:p-6">
            <div className="flex min-w-0 items-center gap-4">
              <span aria-hidden="true" className="hidden size-14 shrink-0 place-items-center rounded-full bg-primary-soft text-[1.15rem] sm:grid font-bold text-primary">
                {initialsOf(p.name ?? p.display) ?? <UserRound className="size-6" />}
              </span>
              <div className="min-w-0">
                <h1 className="text-[1.85rem] font-bold leading-tight tracking-[-0.02em]">{p.name ?? p.display}</h1>
                {p.name && <p className="text-[0.95rem] text-muted" data-testid="patient-identity">{p.display}{p.rc ? ` · RČ ${p.rc}` : ""}{p.birth_date ? ` · nar. ${czDate(p.birth_date)}` : ""}</p>}
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                  {sleep && <SeverityBadge s={p.severity} />}
                  {sleep && <AdherenceBadge c={p.adherence_category} pct={p.adherence_30d_pct} />}
                  {p.new_on_pap && <Pill tone="info">prvních 30 dní terapie</Pill>}
                  {p.dg && <span className="text-[0.95rem] text-muted"><strong className="font-semibold text-foreground">{p.dg.code}</strong> {p.dg.text}</span>}
                </div>
              </div>
            </div>
            {last30.length > 0 && (
              <div className="min-w-0">
                <p className="mb-1.5 text-[0.85rem] font-medium text-muted">Posledních {last30.length} nocí</p>
                <NightStrip nights={last30} size="sm" />
              </div>
            )}
          </div>
        </div>

        {sleep && <section aria-label="Klíčové hodnoty" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard label="AHI diagnostika → léčba" value={<>{fmt(ahiDiag)} <span className="text-muted">→</span> {fmt(p.ahi_residual)}</>} hint="apnoe-hypopnoe index, /h" />
          <KpiCard label="Denní spavost (ESS)" value={p.ess_last ?? "–"}
            delta={p.ess_delta ? { text: `${p.ess_delta > 0 ? "+" : ""}${p.ess_delta}`, tone: p.ess_delta > 0 ? "warn" : "ok" } : undefined} hint="bodů z 24, od minulého dotazníku" />
          <KpiCard label="Užití průměrně" value={summary ? `${fmt(summary.avg_usage_h_all)} h` : "–"} hint="za noc, posledních 30 dní" />
          <KpiCard label="Příští kontrola" value={czDate(p.next_visit)} hint={p.device ? `${p.device.manufacturer} ${p.device.model}` : "bez PAP přístroje"} />
        </section>}

        <ModuleCards patientId={id} />

        <Card title="Zprávy, žádosti a objednávky" description="Vše se předvyplní z dat pacienta, AI části potvrzujete vy.">
          <div className="flex flex-wrap gap-2">
            <Link href={`/pacienti/${id}/dokument`} className={linkButton("primary")}><FilePenLine aria-hidden="true" className="size-4" />Tvorba dokumentu</Link>
            {sleep && TEMPLATES.map((t) => (
              <Button key={t.id} variant="secondary" disabled={busy} onClick={() => newReport(t.id)}>{t.label}</Button>
            ))}
            <Link href={`/pacienti/${id}/kontrola`} className={linkButton("secondary")} data-testid="visit-checklist-link">Kontrolní list před návštěvou</Link>
            <Link href={`/kalendar?novy=${id}`} className={linkButton("secondary")}>Objednat termín</Link>
            <Link href={`/pacienti/${id}/epoukaz`} className={linkButton("secondary")}>ePoukaz</Link>
            {sleep && <Link href={`/pacienti/${id}/protokol`} className={linkButton("secondary")}>Noční protokol (PSG)</Link>}
            {sleep && <Link href={`/pacienti/${id}/objednavka`} className={linkButton("secondary")} data-testid="order-new">Objednat pomůcky (ePoukaz)</Link>}
          </div>
          {sleep && <InsuranceExport patientId={id} />}
        </Card>

        <PatientAppCard patientId={id} display={p.display} />

        {last30.length > 0 && (
          <Card title="Posledních 30 nocí s přístrojem" description="jedno políčko je jedna noc">
            <div className="flex flex-wrap items-center gap-x-10 gap-y-4">
              <NightStrip nights={last30} />
              {p.adherence_30d_pct !== null && (
                <p className="text-[0.95rem] text-muted"><span className="block text-[2rem] font-bold leading-tight text-foreground">{fmt(p.adherence_30d_pct)} %</span>nocí alespoň 4 hodiny</p>
              )}
            </div>
          </Card>
        )}
      </header>
      <ErrorBox error={error} />

      {p.alerts.length > 0 && (
        <Card title={`Varování (${p.alerts.length})`}>
          <ul className="space-y-2">
            {p.alerts.map((a) => (
              <li key={a.code} className={`rounded-lg border-l-4 px-4 py-2.5 ${alertClass(a.severity)}`}>
                <span className="font-semibold">{alertLabel(a.code)}</span> <span className="text-foreground/80">{a.text}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {sleep && <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Efektivita léčby" className="lg:col-span-2">
          <div className="grid gap-6 md:grid-cols-2">
            <BeforeAfter label="AHI (apnoe-hypopnoe index)" unit="/h" before={ahiDiag ?? null} after={p.ahi_residual} />
            <LineSeries label="Denní spavost (ESS)" unit="b." points={essPts} refLine={10} />
            <LineSeries label="Reziduální AHI na PAP" unit="/h" points={papAhi} refLine={10} />
            <LineSeries label="BMI" unit="kg/m²" points={obs?.bmi ?? []} />
          </div>
        </Card>
        <Card title="PAP terapie (30 nocí)">
          {summary ? (
            <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-2.5 text-[0.95rem]">
              <dt className="text-muted">Noci ≥ 4 h</dt><dd className="text-right font-semibold">{fmt(summary.pct_ge4h)} %</dd>
              {!!summary.excused_nights?.length && <><dt className="text-muted">Omluveno (nemoc)</dt><dd className="text-right font-semibold" data-testid="excused-nights">{summary.excused_nights.length} {summary.excused_nights.length === 1 ? "noc" : summary.excused_nights.length < 5 ? "noci" : "nocí"}</dd></>}
              <dt className="text-muted">Průměr užití</dt><dd className="text-right font-semibold">{fmt(summary.avg_usage_h_all)} h</dd>
              <dt className="text-muted">Reziduální AHI</dt><dd className="text-right font-semibold">{fmt(summary.ahi_mean)} /h</dd>
              <dt className="text-muted">Únik P95</dt><dd className="text-right font-semibold">{fmt(summary.leak_p95_l_min)} l/min</dd>
              <dt className="text-muted">Tlak medián</dt><dd className="text-right font-semibold">{fmt(summary.pressure_median_cmh2o)} cm H₂O</dd>
              <dt className="text-muted">Kód VZP (návrh)</dt><dd className="text-right font-semibold">{summary.vzp_code.code}</dd>
            </dl>
          ) : <p className="text-muted">Pacient zatím nemá PAP přístroj.</p>}
          {p.device && (
            <p className="mt-3 border-t border-line pt-3 text-sm text-muted">
              {p.device.manufacturer} {p.device.model}, režim {p.device.mode}, od {czDate(p.device.issued)}
            </p>
          )}
        </Card>
      </div>}

      {nights.length > 0 && <Card title="Užívání přístroje po nocích" description="posledních 90 nocí, čárkovaná linka = 4 hodiny"><UsageBars nights={nights} /></Card>}

      <PatientFollowup patientId={id} />
      <PatientQuestionnaires patientId={id} />
      <PatientDiary patientId={id} />
      <PatientNotes patientId={id} />

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Časová osa">
          <ol className="space-y-3.5">
            {timeline.slice(0, 14).map((e, i) => (
              <li key={i} className="flex gap-3">
                <span className="w-24 shrink-0 pt-0.5 text-[0.88rem] tabular-nums text-muted">{czDate(e.date)}</span>
                <div>
                  <p className="font-semibold">{tlTitle(e)} <span className="ml-1 rounded bg-surface px-1.5 py-0.5 text-[0.8rem] font-normal text-muted">{KIND_CS[e.kind] ?? e.kind}</span></p>
                  {e.summary && <p className="text-[0.95rem] text-muted">{e.summary}</p>}
                </div>
              </li>
            ))}
          </ol>
        </Card>
        <Card title="Údaje">
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2.5 text-[0.95rem]">
            <dt className="text-muted">Výška / váha</dt><dd>{fmt(p.anthropometry?.height_cm)} cm / {fmt(p.anthropometry?.weight_kg)} kg</dd>
            <dt className="text-muted">BMI</dt><dd>{fmt(p.anthropometry?.bmi)}</dd>
            <dt className="text-muted">Obvod krku</dt><dd>{fmt(p.anthropometry?.neck_cm)} cm</dd>
            <dt className="text-muted">Pas / boky</dt><dd>{p.anthropometry?.waist_cm || p.anthropometry?.hip_cm ? `${fmt(p.anthropometry?.waist_cm)} cm / ${fmt(p.anthropometry?.hip_cm)} cm` : "–"}</dd>
            <dt className="text-muted">Poměr pas/boky, pas/výška</dt><dd>{fmt(p.anthropometry?.waist_hip_ratio, 2)} / {fmt(p.anthropometry?.waist_height_ratio, 2)}</dd>
            <dt className="text-muted">TK / TF</dt><dd>{p.anthropometry?.bp_sys ? `${p.anthropometry.bp_sys}/${p.anthropometry.bp_dia} mmHg` : "–"} / {p.anthropometry?.heart_rate ? `${p.anthropometry.heart_rate}/min` : "–"}</dd>
            <dt className="text-muted">Příští kontrola</dt><dd>{czDate(p.next_visit)}</dd>
            <dt className="text-muted">Nárok na komponenty</dt>
            <dd className="flex flex-wrap gap-x-3 gap-y-1">{p.entitlements && Object.entries(p.entitlements).some(([, v]) => v.entitled_now)
              ? Object.entries(p.entitlements).filter(([, v]) => v.entitled_now).map(([k]) => (
                <Link key={k} href={`/pacienti/${id}/epoukaz?novy=${k}`} className="font-semibold text-primary hover:underline" title="Vystavit předvyplněný poukaz">{k.replace("zvlhcovac", "zvlhčovač")}: vystavit poukaz</Link>))
              : "–"}</dd>
          </dl>
          {p.conditions.length > 0 && (
            <>
              <h3 className="mt-4 font-semibold">Diagnózy</h3>
              <ul className="mt-1 list-disc pl-5 text-[0.95rem]">{p.conditions.map((c, i) => <li key={i}>{c.code} {c.text}</li>)}</ul>
            </>
          )}
        </Card>
      </div>

      {p.pap_plan && p.pap_plan.length > 0 && <PapPlanCard patientId={p.id} plan={p.pap_plan} />}
      {sleep && <DrivingCard patientId={p.id} />}
      <ContactCard patientId={p.id} />
      <PatientEmailCard patientId={p.id} />
      <PatientOrdersCard patientId={p.id} />
      {sleep && <PatientPsgProtocols patientId={p.id} />}
      {sleep && <SimilarPatients patientId={p.id} />}
    </div>
  );
}

/** Iniciály do kolečka v hlavičce (tituly vynechá, u pseudonymu „S011 · …“ vrátí null). */
function initialsOf(label: string): string | null {
  if (/^S\d+/.test(label)) return null; // pseudonym: ikona místo písmen
  return label.replace(/^(MUDr|MVDr|Mgr|Bc|Ing)\.\s*/i, "").split(/\s+/).map((w) => w.match(/\p{L}/u)?.[0] ?? "").join("").slice(0, 2).toUpperCase() || "?";
}

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <PatientPage />
    </Suspense>
  );
}
