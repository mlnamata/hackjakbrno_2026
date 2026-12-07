"use client";

// Přehled (docs/24 §3.3): pás čísel, worklist seřazený podle závažnosti, administrativa sbalená, vpravo
// to, co přišlo od pacientů. Hlavní úkol je třídit pozornost lékaře.
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, ChevronRight } from "lucide-react";
import { Card, Empty, ErrorBox, KpiCard, Loading, PageHeader, Pill, StatusDot, alertTone, linkButton } from "@/components/ui";
import { api, czDate, lastSource, postJson } from "@/lib/api";
import { alertLabel, SEVERITY_LABEL } from "@/lib/labels";
import { DoctorMessages } from "@/components/doctor-messages";
import { SubmissionsFeed } from "@/components/submissions";
import { TelemetryCard } from "@/components/insights";
import { AidRequests } from "@/components/aid-requests";
import { PatientMessagesCard } from "@/components/patient-messages-card";
import { TodayAppointments } from "@/components/today-appointments";
import type { Alert, Overview, PatientRow } from "@/lib/types";
import { nameOr, usePatientNames } from "@/lib/patient-names";
import { SimDot } from "@/components/sim-dot";
import { TimeSavedTile } from "@/components/time-saved";

type Filter = "all" | "high" | "medium" | "low" | "new";
const RANK = { high: 0, medium: 1, low: 2 } as const;
const BAR: Record<string, string> = { high: "bg-bad", medium: "bg-warn", low: "bg-info" };

/** Jeden pacient = jedna položka se všemi jeho varováními (seřazená podle závažnosti). */
function PatientAlerts({ rows, name, onAck, isNew }: { rows: Alert[]; name: string; onAck: (id: string) => void; isNew: boolean }) {
  const a0 = rows[0];
  return (
    <li className="relative flex flex-wrap items-start gap-x-4 gap-y-2 py-3 pl-5" data-testid={`wl-${a0.patient_id}`}>
      <span aria-hidden="true" className={`absolute bottom-3 left-0 top-3 w-1 rounded-full ${BAR[a0.severity]}`} />
      <div className="min-w-0 flex-1 basis-64">
        <p className="flex flex-wrap items-baseline gap-x-3">
          <Link href={`/pacienti/${a0.patient_id}`} className="font-semibold text-foreground underline-offset-2 hover:text-primary hover:underline">{name}</Link>
          <span className="text-[0.85rem] text-muted">{name !== a0.patient_display && `${a0.patient_display} · `}{czDate(a0.created_at)}{isNew && ", nováček na PAP"}</span>
        </p>
        <div className="mt-1 space-y-1">
          {rows.map((a) => (
            <div key={a.id} className="flex items-center gap-x-2.5">
              <span className="sr-only">{SEVERITY_LABEL[a.severity]} závažnost:</span>
              <Pill tone={alertTone(a.severity)} className="font-semibold">{alertLabel(a.code)}</Pill>
              <span className="min-w-0 flex-1 text-[0.95rem] text-muted">{a.text}</span>
              <button type="button" onClick={() => onAck(a.id)} aria-label={`Vyřízeno: ${alertLabel(a.code)}, ${name}`}
                className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-md px-2 text-[0.85rem] font-semibold text-primary hover:bg-primary-soft"><Check aria-hidden="true" className="size-4" />Vyřízeno</button>
            </div>
          ))}
        </div>
      </div>
      <Link href={`/pacienti/${a0.patient_id}`} className={`${linkButton("secondary")} min-h-10 shrink-0 px-3`} aria-label={`Otevřít ${name}`}>Otevřít</Link>
    </li>
  );
}

function byPatient(rows: Alert[]): Alert[][] {
  const m = new Map<string, Alert[]>();
  for (const a of rows) m.set(a.patient_id, [...(m.get(a.patient_id) ?? []), a]);
  return [...m.values()];
}

function Group({ title, rows, onAck, newIds, names }: { title?: string; rows: Alert[]; onAck: (id: string) => void; newIds: Set<string>; names: Map<string, string> }) {
  if (!rows.length) return null;
  const groups = byPatient(rows);
  return (
    <div className="mt-3">
      {title && <h3 className="border-b border-line pb-2 text-[0.92rem] font-semibold text-muted">{title} ({groups.length} {groups.length === 1 ? "pacient" : groups.length < 5 ? "pacienti" : "pacientů"}, {rows.length} varování)</h3>}
      <ul className="divide-y divide-line">{groups.map((g) => <PatientAlerts key={g[0].patient_id} rows={g} name={g[0].patient_name ?? nameOr(names, g[0].patient_id, g[0].patient_display)} onAck={onAck} isNew={newIds.has(g[0].patient_id)} />)}</ul>
    </div>
  );
}

/** Pozdrav podle denní doby a dnešní den nad nadpisem přehledu. Až v prohlížeči (čas serveru je v UTC). */
function Greeting() {
  const [text, setText] = useState("\u00a0");
  useEffect(() => {
    const d = new Date(), h = d.getHours();
    const hi = h < 10 ? "Dobré ráno" : h < 18 ? "Dobrý den" : "Dobrý večer";
    // eslint-disable-next-line react-hooks/set-state-in-effect -- čas prohlížeče, na serveru by nesouhlasil
    setText(`${hi} · ${d.toLocaleDateString("cs-CZ", { weekday: "long", day: "numeric", month: "long" })}`);
  }, []);
  return <>{text}</>;
}

export default function Dashboard() {
  const [ov, setOv] = useState<Overview | null>(null);
  const [alerts, setAlerts] = useState<Alert[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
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

  const names = usePatientNames();
  // nejzávažnější pacienti nahoře; v rámci pacienta varování od nejzávažnějšího
  const sorted = useMemo(() => {
    const worst = new Map<string, number>();
    for (const a of alerts ?? []) worst.set(a.patient_id, Math.min(worst.get(a.patient_id) ?? 9, RANK[a.severity]));
    return [...(alerts ?? [])].sort((x, y) => RANK[x.severity] - RANK[y.severity]
      || (worst.get(x.patient_id) ?? 9) - (worst.get(y.patient_id) ?? 9) || x.patient_display.localeCompare(y.patient_display, "cs"));
  }, [alerts]);
  const shown = sorted.filter((a) => filter === "all" || (filter === "new" ? newIds.has(a.patient_id) : a.severity === filter));
  const clinical = filter === "all" ? shown.filter((a) => a.severity !== "low") : shown;
  // pacient s aspoň jedním vysokým varováním je celý ve skupině „Vysoká“ (i se svými středními)
  const highIds = new Set(clinical.filter((a) => a.severity === "high").map((a) => a.patient_id));
  const admin = filter === "all" ? shown.filter((a) => a.severity === "low") : [];
  const count = (sev: "high" | "medium" | "low") => (alerts ?? []).filter((a) => a.severity === sev).length;
  const nPatients = (sev: "high" | "medium") => new Set((alerts ?? []).filter((a) => a.severity === sev).map((a) => a.patient_id)).size;
  const adh = ov?.adherence ?? {};
  const adhTotal = (adh.good ?? 0) + (adh.risk ?? 0) + (adh.poor ?? 0);
  const pct = (n: number) => (adhTotal ? Math.round((n / adhTotal) * 100) : 0);
  const FILTERS: [Filter, string, number | null][] = [
    ["all", "Vše", null], ["high", "Vysoká", count("high")], ["medium", "Střední", count("medium")], ["low", "Nízká", count("low")],
    ["new", "Nováčci na PAP", (alerts ?? []).filter((a) => newIds.has(a.patient_id)).length],
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Přehled" crumb={<Greeting />}
        sub={<>{ov ? (ov.today ? `Stav k ${czDate(ov.today)}` : "") : "Načítám…"}<SimDot show={lastSource === "offline" || (!!ov && !ov.today)} /></>}
      />
      <ErrorBox error={error} />
      <DoctorMessages />

      {ov ? (
        <>
          <section aria-label="Souhrn" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard label="Vysoká závažnost" value={count("high")} tone={count("high") ? "bad" : undefined} hint={`varování u ${nPatients("high")} pacientů`} />
            <KpiCard label="Střední závažnost" value={count("medium")} tone={count("medium") ? "warn" : undefined} hint={`varování u ${nPatients("medium")} pacientů`} />
            <KpiCard label="Na PAP terapii" value={ov.on_pap} hint={`z ${ov.patients} pacientů, nováčci ${ov.new_on_pap ?? 0}`} />
            <KpiCard label="Změna ESS na léčbě"
              value={ov.ess_mean_change === null ? "–" : `${ov.ess_mean_change > 0 ? "+" : ""}${ov.ess_mean_change.toLocaleString("cs-CZ")}`}
              delta={ov.ess_mean_change !== null ? { text: ov.ess_mean_change < 0 ? "zlepšení" : "zhoršení", tone: ov.ess_mean_change < 0 ? "ok" : "warn" } : undefined}
              hint="průměr bodů, nižší je lepší" />
            <TimeSavedTile />
          </section>

          <Card title="Adherence k PAP" description={`${adhTotal} pacientů na PAP, podíl nocí s užitím alespoň 4 hodiny za posledních 30 dní`}>
            <div className="flex h-3 gap-1 overflow-hidden rounded-full" role="img"
              aria-label={`Dobrá ${adh.good ?? 0}, riziko ${adh.risk ?? 0}, nedostatečná ${adh.poor ?? 0}`}>
              {pct(adh.good ?? 0) > 0 && <span className="rounded-full bg-ok" style={{ width: `${pct(adh.good ?? 0)}%` }} />}
              {pct(adh.risk ?? 0) > 0 && <span className="rounded-full bg-warn" style={{ width: `${pct(adh.risk ?? 0)}%` }} />}
              {pct(adh.poor ?? 0) > 0 && <span className="rounded-full bg-bad" style={{ width: `${pct(adh.poor ?? 0)}%` }} />}
            </div>
            <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-2 text-[0.95rem]">
              {([["dobrá (≥ 70 % nocí)", adh.good ?? 0, "ok"], ["riziko", adh.risk ?? 0, "warn"], ["nedostatečná", adh.poor ?? 0, "bad"]] as const).map(([l, n, t]) => (
                <div key={l} className="flex items-baseline gap-2">
                  <dt className="text-muted"><StatusDot tone={t}>{l}</StatusDot></dt>
                  <dd className="font-semibold tabular-nums">{n} <span className="font-normal text-muted">({pct(n)} %)</span></dd>
                </div>
              ))}
            </dl>
          </Card>
        </>
      ) : !error && <Loading />}

      <div className="grid gap-7 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <section id="worklist" aria-labelledby="wl" className="min-w-0 scroll-mt-4 rounded-[var(--radius-card)] border border-line bg-white shadow-[var(--shadow-card)] p-5 md:p-6">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
            <h2 id="wl" className="text-[1.15rem] font-semibold">Varování k vyřízení{alerts ? ` (${shown.length})` : ""}</h2>
            <div className="flex flex-wrap gap-1 rounded-lg bg-surface p-1" role="group" aria-label="Filtr závažnosti">
              {FILTERS.map(([f, l, n]) => (
                <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}
                  className={`min-h-10 rounded-md px-3 text-[0.9rem] ${filter === f ? "bg-white font-semibold text-foreground shadow-[0_0_0_1px_var(--line),var(--shadow-card)]" : "text-muted hover:text-foreground"}`}>
                  {l}{alerts && n !== null ? <span className="ml-1 tabular-nums">{n}</span> : null}
                </button>
              ))}
            </div>
          </div>
          {!alerts ? <Loading /> : shown.length === 0 ? <Empty>Nic k vyřízení. Nová varování se tu objeví samy.</Empty> : (
            <>
              {filter === "all" || filter === "new" ? (
                <>
                  <Group title="Vysoká závažnost" rows={clinical.filter((a) => highIds.has(a.patient_id))} onAck={ack} newIds={newIds} names={names} />
                  <Group title="Střední závažnost" rows={clinical.filter((a) => !highIds.has(a.patient_id) && a.severity === "medium")} onAck={ack} newIds={newIds} names={names} />
                  {filter === "new" && <Group title="Nízká závažnost" rows={clinical.filter((a) => a.severity === "low")} onAck={ack} newIds={newIds} names={names} />}
                </>
              ) : <Group rows={clinical} onAck={ack} newIds={newIds} names={names} />}
              {admin.length > 0 && (
                <details className="group mt-5 rounded-lg border border-line bg-surface">
                  <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 font-semibold text-foreground [&::-webkit-details-marker]:hidden">
                    <ChevronRight aria-hidden="true" className="size-4 transition-transform group-open:rotate-90" />
                    Administrativa ({admin.length})
                    <span className="font-normal text-muted">nároky na komponenty, blížící se kontroly</span>
                  </summary>
                  <ul className="divide-y divide-line rounded-b-lg bg-white px-4">
                    {byPatient(admin).map((g) => <PatientAlerts key={g[0].patient_id} rows={g} name={g[0].patient_name ?? nameOr(names, g[0].patient_id, g[0].patient_display)} onAck={ack} isNew={newIds.has(g[0].patient_id)} />)}
                  </ul>
                </details>
              )}
            </>
          )}
        </section>

        <aside className="space-y-7" aria-label="Od pacientů a provoz">
          <PatientMessagesCard />
          <TodayAppointments today={ov?.today} />
          <SubmissionsFeed title="Nové dotazníky od pacientů" limit={5} compact />
          <AidRequests />
          <TelemetryCard limit={4} compact />
        </aside>
      </div>
    </div>
  );
}

