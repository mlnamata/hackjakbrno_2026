"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Button, ErrorBox, Kpi, Loading } from "@/components/ui";
import { api, czDate, lastSource, postJson } from "@/lib/api";
import { DoctorMessages } from "@/components/doctor-messages";
import { SubmissionsFeed } from "@/components/submissions";
import { TelemetryCard, TimeSavedTile } from "@/components/insights";
import type { Alert, Overview, PatientRow } from "@/lib/types";

const SEV_CS = { high: "vysoká", medium: "střední", low: "nízká" } as const;
const CODE_CS: Record<string, string> = {
  non_use: "Nepoužívá přístroj", low_adherence: "Nízká adherence", residual_ahi: "Vysoké reziduální AHI",
  high_leak: "Vysoký únik", ess_worse: "Zhoršení ESS", entitlement_due: "Nárok na komponenty",
  visit_due: "Blíží se kontrola", driving_risk: "Riziko při řízení", missing_data: "Chybí data z cloudu", data_mismatch: "Nesoulad v datech",
};

export default function Dashboard() {
  const [ov, setOv] = useState<Overview | null>(null);
  const [alerts, setAlerts] = useState<Alert[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "high" | "medium" | "low" | "new">("all");
  const [newIds, setNewIds] = useState<Set<string>>(new Set()); // nováčci: prvních 30 dní terapie (docs/05 §4.10)

  const load = useCallback(() => {
    Promise.all([api<Overview>("/analytics/overview"), api<Alert[]>("/alerts?status=open")])
      .then(([o, a]) => { setOv(o); setAlerts(a); })
      .catch((e: Error) => setError(e.message));
    api<PatientRow[]>("/patients").then((p) => setNewIds(new Set(p.filter((x) => x.new_on_pap).map((x) => x.id)))).catch(() => undefined);
  }, []);
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, [load]);

  async function ack(id: string) {
    try {
      await postJson(`/alerts/${encodeURIComponent(id)}/ack`, { note: "vyřízeno z přehledu" });
      setAlerts((a) => a?.filter((x) => x.id !== id) ?? null);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }

  const shown = (alerts ?? []).filter((a) => filter === "all" || (filter === "new" ? newIds.has(a.patient_id) : a.severity === filter));
  const count = (sev: "high" | "medium" | "low") => (alerts ?? []).filter((a) => a.severity === sev).length;
  const nPatients = new Set((alerts ?? []).map((a) => a.patient_id)).size;
  const adh = ov?.adherence ?? {};
  const adhTotal = (adh.good ?? 0) + (adh.risk ?? 0) + (adh.poor ?? 0);
  const seg = (n: number) => `${adhTotal ? (n / adhTotal) * 100 : 0}%`;
  const TOP: Record<string, string> = { high: "border-t-red-600", medium: "border-t-amber-500", low: "border-t-sky-500" };
  const SEV_TXT: Record<string, string> = { high: "text-red-700", medium: "text-amber-800", low: "text-sky-800" };
  const FILTERS = [["all", "Vše"], ["high", "Vysoká"], ["medium", "Střední"], ["low", "Nízká"], ["new", "Nováčci (30 dní)"]] as const;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold text-foreground">Přehled spánkového centra</h1>
          <p className="text-muted">
            {ov?.today ? `Stav k ${czDate(ov.today)}` : "Načítám…"}
            {lastSource === "offline" && " · offline data (Pi nedostupné)"}
          </p>
        </div>
        <Link href="/kiosk"><Button variant="secondary">Dotazník pro pacienta (QR)</Button></Link>
      </div>
      <ErrorBox error={error} />

      <DoctorMessages />

      {ov ? (
        <section aria-label="Souhrn" className="flex flex-wrap gap-4">
          <div className="flex min-w-0 flex-[2_1_520px] flex-wrap items-center gap-6 rounded-lg border border-line bg-white p-6">
            <div className="flex-1 basis-60">
              <p className="text-muted">Dnes vyžaduje pozornost</p>
              <p className="my-1 text-6xl font-bold tabular-nums leading-none text-primary">{ov.open_alerts}</p>
              <p>varování u {alerts ? nPatients : "…"} pacientů{alerts && count("high") > 0 && <>, z toho <strong className="text-red-700">{count("high")} s vysokou závažností</strong></>}</p>
              <a href="#worklist" className="mt-4 inline-flex min-h-11 items-center rounded-lg bg-primary px-5 font-medium text-white hover:opacity-85">Projít worklist</a>
            </div>
            <div className="flex-1 basis-60">
              <p className="mb-2 text-sm font-medium text-muted">Adherence k PAP ({adhTotal} pacientů)</p>
              <div className="flex h-5 overflow-hidden rounded-full bg-white ring-1 ring-line" role="img"
                aria-label={`Dobrá ${adh.good ?? 0}, riziko ${adh.risk ?? 0}, nedostatečná ${adh.poor ?? 0}`}>
                <div className="bg-emerald-600" style={{ width: seg(adh.good ?? 0) }} />
                <div className="bg-amber-500" style={{ width: seg(adh.risk ?? 0) }} />
                <div className="bg-red-600" style={{ width: seg(adh.poor ?? 0) }} />
              </div>
              <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                <li><span className="mr-1.5 inline-block size-2.5 rounded-full bg-emerald-600" />dobrá {adh.good ?? 0}</li>
                <li><span className="mr-1.5 inline-block size-2.5 rounded-full bg-amber-500" />riziko {adh.risk ?? 0}</li>
                <li><span className="mr-1.5 inline-block size-2.5 rounded-full bg-red-600" />nedostatečná {adh.poor ?? 0}</li>
              </ul>
            </div>
          </div>
          <div className="grid min-w-0 flex-[1_1_300px] grid-cols-2 gap-3">
            <Kpi label="Pacienti" value={ov.patients} hint={`na PAP ${ov.on_pap}`} />
            <Kpi label="Nováčci na PAP" value={ov.new_on_pap ?? 0} hint="prvních 30 dní" />
            <Kpi label="Dobrá adherence" value={adh.good ?? 0} hint={`z ${adhTotal} na PAP`} tone="good" />
            <Kpi label="Změna ESS" value={ov.ess_mean_change === null ? "–" : `${ov.ess_mean_change > 0 ? "+" : ""}${ov.ess_mean_change.toLocaleString("cs-CZ")}`} hint="body, nižší = lepší" />
            <div className="col-span-2"><TimeSavedTile /></div>
          </div>
        </section>
      ) : !error && <Loading />}

      <SubmissionsFeed title="Nové dotazníky od pacientů" limit={5} />

      <TelemetryCard />

      <section id="worklist" aria-labelledby="wl" className="scroll-mt-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="wl" className="text-xl font-semibold">Varování k vyřízení{alerts ? ` (${shown.length})` : ""}</h2>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtr závažnosti">
            {FILTERS.map(([f, l]) => (
              <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}
                className={`min-h-10 rounded-full px-4 text-sm font-medium ${filter === f ? "bg-primary text-white" : "bg-white text-primary ring-1 ring-line hover:bg-primary-soft"}`}>
                {l}{alerts && f !== "all" ? ` ${f === "new" ? (alerts ?? []).filter((a) => newIds.has(a.patient_id)).length : count(f)}` : ""}
              </button>
            ))}
          </div>
        </div>
        {!alerts ? <Loading /> : shown.length === 0 ? <p className="text-muted">Nic k řešení.</p> : (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(290px,1fr))] gap-4">
            {shown.map((a) => (
              <li key={a.id} className={`flex flex-col gap-2 rounded-lg border border-line border-t-4 bg-white p-4 ${TOP[a.severity]}`}>
                <div className="flex items-center justify-between text-sm">
                  <span className={`font-semibold uppercase tracking-wide ${SEV_TXT[a.severity]}`}>{SEV_CS[a.severity]}</span>
                  <span className="text-muted">{czDate(a.created_at)}</span>
                </div>
                <h3 className="text-lg font-semibold leading-snug">{CODE_CS[a.code] ?? a.code}</h3>
                <p className="text-sm">
                  <Link className="inline-flex min-h-11 items-center font-medium text-primary underline-offset-2 hover:underline" href={`/pacienti/${a.patient_id}`}>{a.patient_display}</Link>
                </p>
                <p className="rounded-lg bg-surface px-3 py-2 text-[0.95rem]">{a.text}</p>
                <div className="mt-auto flex gap-2 pt-1">
                  <Link href={`/pacienti/${a.patient_id}`} className="inline-flex min-h-11 flex-1 items-center justify-center rounded-lg bg-white font-medium text-primary ring-1 ring-primary/30 hover:bg-primary-soft">Otevřít</Link>
                  <Button variant="ghost" onClick={() => ack(a.id)}>Vyřízeno</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
