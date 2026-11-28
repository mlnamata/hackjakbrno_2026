"use client";

// Přehled (docs/24 §3.3): pás čísel, worklist seřazený podle závažnosti, administrativa sbalená, vpravo
// to, co přišlo od pacientů. Hlavní úkol je třídit pozornost lékaře.
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, ChevronRight, TrendingDown, TriangleAlert, Wind } from "lucide-react";
import { Button, Card, Empty, ErrorBox, Gauge, KpiCard, Loading, PageHeader, Ring, linkButton } from "@/components/ui";
import { api, czDate, lastSource, postJson } from "@/lib/api";
import { alertLabel, SEVERITY_LABEL } from "@/lib/labels";
import { DoctorMessages } from "@/components/doctor-messages";
import { SubmissionsFeed } from "@/components/submissions";
import { TelemetryCard } from "@/components/insights";
import type { Alert, Overview, PatientRow } from "@/lib/types";

type Filter = "all" | "high" | "medium" | "low" | "new";
const RANK = { high: 0, medium: 1, low: 2 } as const;
const BAR: Record<string, string> = { high: "bg-bad", medium: "bg-warn", low: "bg-info" };
const TXT: Record<string, string> = { high: "text-bad", medium: "text-warn", low: "text-info" };

function AlertRow({ a, onAck, isNew }: { a: Alert; onAck: (id: string) => void; isNew: boolean }) {
  return (
    <li className="relative flex flex-wrap items-start gap-x-4 gap-y-1 py-3 pl-5">
      <span aria-hidden="true" className={`absolute bottom-3 left-0 top-3 w-1 rounded-full ${BAR[a.severity]}`} />
      <div className="min-w-0 flex-1 basis-64">
        <p className="flex flex-wrap items-baseline gap-x-3">
          <Link href={`/pacienti/${a.patient_id}`} className="font-semibold text-foreground underline-offset-2 hover:text-primary hover:underline">{a.patient_display}</Link>
          <span className="text-[0.85rem] text-muted">{czDate(a.created_at)}{isNew && ", nováček na PAP"}</span>
          <span className="sr-only">{SEVERITY_LABEL[a.severity]} závažnost</span>
        </p>
        <p className="mt-0.5"><span className={`font-semibold ${TXT[a.severity]}`}>{alertLabel(a.code)}</span> <span className="text-[0.95rem] text-muted">{a.text}</span></p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Link href={`/pacienti/${a.patient_id}`} className={`${linkButton("secondary")} min-h-10 px-3`} aria-label={`Otevřít ${a.patient_display}`}>Otevřít</Link>
        <Button variant="ghost" size="sm" onClick={() => onAck(a.id)}>Vyřízeno</Button>
      </div>
    </li>
  );
}

function Group({ title, rows, onAck, newIds }: { title?: string; rows: Alert[]; onAck: (id: string) => void; newIds: Set<string> }) {
  if (!rows.length) return null;
  return (
    <div className="mt-3">
      {title && <h3 className="border-b border-line pb-2 text-[0.92rem] font-semibold text-muted">{title} ({rows.length})</h3>}
      <ul className="divide-y divide-line">{rows.map((a) => <AlertRow key={a.id} a={a} onAck={onAck} isNew={newIds.has(a.patient_id)} />)}</ul>
    </div>
  );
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

  const sorted = useMemo(() => [...(alerts ?? [])].sort((x, y) => RANK[x.severity] - RANK[y.severity] || x.patient_display.localeCompare(y.patient_display, "cs")), [alerts]);
  const shown = sorted.filter((a) => filter === "all" || (filter === "new" ? newIds.has(a.patient_id) : a.severity === filter));
  const clinical = filter === "all" ? shown.filter((a) => a.severity !== "low") : shown;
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
      <PageHeader title="Přehled"
        sub={<>{ov?.today ? `Stav k ${czDate(ov.today)}` : "Načítám…"}{lastSource === "offline" && ". Offline data, Raspberry Pi neodpovídá."}</>}
        crumb="Klinika" />
      <ErrorBox error={error} />
      <DoctorMessages />

      {ov ? (
        <>
          <section aria-label="Souhrn" className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard icon={TriangleAlert} label="Vysoká závažnost" value={count("high")} tone={count("high") ? "bad" : undefined} hint={`varování u ${nPatients("high")} pacientů`} />
            <KpiCard icon={Activity} label="Střední závažnost" value={count("medium")} tone={count("medium") ? "warn" : undefined} hint={`varování u ${nPatients("medium")} pacientů`} />
            <KpiCard icon={Wind} label="Na PAP terapii" value={ov.on_pap} hint={`z ${ov.patients} pacientů, nováčci ${ov.new_on_pap ?? 0}`} />
            <KpiCard icon={TrendingDown} label="Změna ESS na léčbě"
              value={ov.ess_mean_change === null ? "–" : `${ov.ess_mean_change > 0 ? "+" : ""}${ov.ess_mean_change.toLocaleString("cs-CZ")}`}
              delta={ov.ess_mean_change !== null ? { text: ov.ess_mean_change < 0 ? "zlepšení" : "zhoršení", tone: ov.ess_mean_change < 0 ? "ok" : "warn" } : undefined}
              hint="průměr bodů, nižší je lepší" />
          </section>

          <section aria-label="Adherence a léčba" className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            <Card title="Adherence k PAP" description={`${adhTotal} pacientů, noci ≥ 4 h za 30 dní`}>
              <Gauge pct={pct(adh.good ?? 0)} label="Dobrá adherence" sub="pacientů s dobrou adherencí" />
              <ul className="mt-4 grid grid-cols-3 gap-2 text-center text-[0.8rem] leading-tight">
                <li className="rounded-xl bg-ok-soft px-2 py-2"><span className="block text-lg font-bold text-ok">{adh.good ?? 0}</span>dobrá</li>
                <li className="rounded-xl bg-warn-soft px-2 py-2"><span className="block text-lg font-bold text-warn">{adh.risk ?? 0}</span>riziko</li>
                <li className="min-w-0 rounded-xl bg-bad-soft px-1 py-2"><span className="block text-lg font-bold text-bad">{adh.poor ?? 0}</span>nedostateč&shy;ná</li>
              </ul>
            </Card>
            <Card title="Pacienti na PAP" description="podíl léčených pacientů centra">
              <div className="flex flex-col items-center gap-4">
                <Ring value={ov.on_pap} total={ov.patients} label={`z ${ov.patients}`} />
                <dl className="grid w-full grid-cols-2 gap-2 text-[0.88rem]">
                  <div className="rounded-xl bg-surface px-3 py-2"><dt className="text-muted">nováčci</dt><dd className="text-lg font-bold">{ov.new_on_pap ?? 0}</dd></div>
                  <div className="rounded-xl bg-surface px-3 py-2"><dt className="text-muted">bez PAP</dt><dd className="text-lg font-bold">{ov.patients - ov.on_pap}</dd></div>
                </dl>
              </div>
            </Card>
          </section>
        </>
      ) : !error && <Loading />}

      <div className="grid gap-7 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <section id="worklist" aria-labelledby="wl" className="min-w-0 scroll-mt-4 rounded-[var(--radius-card)] border border-line bg-white p-5 md:p-6">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
            <h2 id="wl" className="text-[1.15rem] font-semibold">Varování k vyřízení{alerts ? ` (${shown.length})` : ""}</h2>
            <div className="flex flex-wrap gap-1 rounded-lg bg-surface p-1" role="group" aria-label="Filtr závažnosti">
              {FILTERS.map(([f, l, n]) => (
                <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}
                  className={`min-h-10 rounded-md px-3 text-[0.9rem] ${filter === f ? "bg-white font-semibold text-foreground shadow-[0_0_0_1px_var(--line)]" : "text-muted hover:text-foreground"}`}>
                  {l}{alerts && n !== null ? <span className="ml-1 tabular-nums opacity-70">{n}</span> : null}
                </button>
              ))}
            </div>
          </div>
          {!alerts ? <Loading /> : shown.length === 0 ? <Empty>Nic k vyřízení. Nová varování se tu objeví samy.</Empty> : (
            <>
              {filter === "all" || filter === "new" ? (
                <>
                  <Group title="Vysoká závažnost" rows={clinical.filter((a) => a.severity === "high")} onAck={ack} newIds={newIds} />
                  <Group title="Střední závažnost" rows={clinical.filter((a) => a.severity === "medium")} onAck={ack} newIds={newIds} />
                  {filter === "new" && <Group title="Nízká závažnost" rows={clinical.filter((a) => a.severity === "low")} onAck={ack} newIds={newIds} />}
                </>
              ) : <Group rows={clinical} onAck={ack} newIds={newIds} />}
              {admin.length > 0 && (
                <details className="group mt-5 rounded-lg border border-line bg-surface">
                  <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 font-semibold text-foreground [&::-webkit-details-marker]:hidden">
                    <ChevronRight aria-hidden="true" className="size-4 transition-transform group-open:rotate-90" />
                    Administrativa ({admin.length})
                    <span className="font-normal text-muted">nároky na komponenty, blížící se kontroly</span>
                  </summary>
                  <ul className="divide-y divide-line rounded-b-lg bg-white px-4">
                    {admin.map((a) => <AlertRow key={a.id} a={a} onAck={ack} isNew={newIds.has(a.patient_id)} />)}
                  </ul>
                </details>
              )}
            </>
          )}
        </section>

        <aside className="space-y-7" aria-label="Od pacientů a provoz">
          <SubmissionsFeed title="Nové dotazníky od pacientů" limit={5} compact />
          <TelemetryCard limit={4} compact />
        </aside>
      </div>
    </div>
  );
}

