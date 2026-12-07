"use client";

// Přehled (docs/24 §3.3): pozdrav, čtyři čísla (nejdůležitější zvýrazněné), vlevo worklist seřazený podle
// závažnosti, vpravo adherence a dnešní program, pod tím to, co přišlo od pacientů. Hlavní úkol je třídit pozornost lékaře.
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CalendarDays, ChevronRight, CircleAlert, Moon, TrendingDown } from "@/components/icons";
import { Card, Empty, ErrorBox, KpiCard, Loading, linkButton } from "@/components/ui";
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

type Filter = "all" | "high" | "medium" | "low" | "new";
const RANK = { high: 0, medium: 1, low: 2 } as const;
const BAR: Record<string, string> = { high: "bg-bad", medium: "bg-warn", low: "bg-info" };
const GREETING = (h: number) => (h < 10 ? "Dobré ráno," : h < 18 ? "Dobrý den," : "Dobrý večer,");
const TXT: Record<string, string> = { high: "text-bad", medium: "text-warn", low: "text-info" };

const AVATAR: Record<string, string> = { high: "bg-bad-soft text-bad", medium: "bg-warn-soft text-warn", low: "bg-info-soft text-info" };
/** Kolečko s iniciálami (u pseudonymu jeho kód, např. S011), barva podle nejvyšší závažnosti. */
function initialsOf(name: string) {
  const code = name.match(/^S\d+/)?.[0];
  if (code) return code;
  return name.replace(/\([^)]*\)/g, "").split(/\s+/).map((w) => w.match(/\p{L}/u)?.[0] ?? "").join("").slice(0, 2).toUpperCase();
}

/** Jeden pacient = jedna položka se všemi jeho varováními (seřazená podle závažnosti). */
function PatientAlerts({ rows, name, onAck, isNew }: { rows: Alert[]; name: string; onAck: (id: string) => void; isNew: boolean }) {
  const a0 = rows[0];
  const ini = initialsOf(name);
  return (
    <li className="flex gap-4 py-4" data-testid={`wl-${a0.patient_id}`}>
      <span aria-hidden="true" className={`grid size-11 shrink-0 place-items-center rounded-full font-bold ${ini.length > 2 ? "text-[0.72rem]" : "text-[0.9rem]"} ${AVATAR[a0.severity]}`}>{ini}</span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <Link href={`/pacienti/${a0.patient_id}`} className="text-[1.02rem] font-bold text-foreground underline-offset-2 hover:text-primary hover:underline">{name}</Link>
            <p className="text-[0.85rem] font-medium text-muted">{name !== a0.patient_display && `${a0.patient_display} · `}{czDate(a0.created_at)}{isNew && " · nováček na PAP"}</p>
          </div>
          <Link href={`/pacienti/${a0.patient_id}`} className={`${linkButton("secondary")} min-h-9 shrink-0 px-3 text-[0.88rem]`} aria-label={`Otevřít ${name}`}>Otevřít</Link>
        </div>
        <ul className="mt-2 space-y-1.5">
          {rows.map((a) => (
            <li key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 rounded-xl bg-slate-50 px-3 py-1">
              <p className="min-w-0 text-[0.93rem]">
                <span className="sr-only">{SEVERITY_LABEL[a.severity]} závažnost:</span>
                <span className={`font-bold ${TXT[a.severity]}`}>{alertLabel(a.code)}</span>
                <span className="ml-2 text-muted">{a.text}</span>
              </p>
              <button type="button" onClick={() => onAck(a.id)} aria-label={`Vyřízeno: ${alertLabel(a.code)}, ${name}`}
                className="min-h-8 rounded-lg px-2.5 text-[0.82rem] font-bold text-primary hover:bg-primary-soft">Vyřízeno</button>
            </li>
          ))}
        </ul>
      </div>
    </li>
  );
}

function byPatient(rows: Alert[]): Alert[][] {
  const m = new Map<string, Alert[]>();
  for (const a of rows) m.set(a.patient_id, [...(m.get(a.patient_id) ?? []), a]);
  return [...m.values()];
}

function Group({ title, rows, onAck, newIds, names }: { title?: string; rows: Alert[]; onAck: (id: string) => void; newIds: Set<string>; names: Map<string, string> }) {
  const [all, setAll] = useState(false);
  if (!rows.length) return null;
  const groups = byPatient(rows);
  const LIMIT = 5; // přehled zůstane krátký, zbytek na kliknutí
  const visible = all ? groups : groups.slice(0, LIMIT);
  return (
    <div className="mt-3">
      {title && (
        <h3 className="mt-3 flex items-center gap-2 border-b border-line pb-2 text-[0.8rem] font-bold uppercase tracking-wide text-muted">
          <span aria-hidden="true" className={`size-2 rounded-full ${BAR[rows[0].severity]}`} />
          {title}<span className="font-semibold normal-case tracking-normal">· {groups.length} {groups.length === 1 ? "pacient" : groups.length < 5 ? "pacienti" : "pacientů"}, {rows.length} varování</span>
        </h3>
      )}
      <ul className="divide-y divide-line">{visible.map((g) => <PatientAlerts key={g[0].patient_id} rows={g} name={g[0].patient_name ?? nameOr(names, g[0].patient_id, g[0].patient_display)} onAck={onAck} isNew={newIds.has(g[0].patient_id)} />)}</ul>
      {groups.length > LIMIT && (
        <button type="button" onClick={() => setAll((v) => !v)} aria-expanded={all}
          className="mt-1 flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-slate-50 text-[0.92rem] font-bold text-primary hover:bg-primary-soft">
          {all ? "Zobrazit méně" : `Zobrazit všech ${groups.length} pacientů`}
          <ChevronRight aria-hidden="true" className={`size-4 transition-transform ${all ? "-rotate-90" : "rotate-90"}`} />
        </button>
      )}
    </div>
  );
}

/** Půlkruhový ukazatel (předloha „Enrollment progress“): oblouk podílu pacientů s dobrou adherencí. */
function Gauge({ pct }: { pct: number }) {
  const r = 80, c = Math.PI * r, v = Math.max(0, Math.min(100, pct));
  return (
    <svg viewBox="0 0 200 112" className="w-full max-w-[15rem]" aria-hidden="true">
      <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="var(--primary-soft)" strokeWidth="18" strokeLinecap="round" />
      <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="var(--primary)" strokeWidth="18" strokeLinecap="round"
        strokeDasharray={`${(v / 100) * c} ${c}`} />
    </svg>
  );
}

/** Adherence k PAP: ukazatel dobré adherence + rozpad do tří kategorií. */
function AdherenceCard({ adh }: { adh: Record<string, number> }) {
  const good = adh.good ?? 0, risk = adh.risk ?? 0, poor = adh.poor ?? 0;
  const total = good + risk + poor;
  const pct = (n: number) => (total ? Math.round((n / total) * 100) : 0);
  const rows = [["Dobrá", "≥ 70 % nocí ≥ 4 h", good, "bg-ok"], ["Riziko", "", risk, "bg-warn"], ["Nedostatečná", "", poor, "bg-bad"]] as const;
  return (
    <Card title="Adherence k PAP" description="posledních 30 dní"
      actions={<Link href="/pacienti" className={`${linkButton("secondary")} min-h-9 px-3 text-[0.85rem]`}>Pacienti <ChevronRight aria-hidden="true" className="size-4" /></Link>}>
      <div className="flex flex-col items-center">
        <div className="relative w-full max-w-[15rem]">
          <Gauge pct={pct(good)} />
          <p className="absolute inset-x-0 bottom-1 text-center text-[2.3rem] font-extrabold leading-none tracking-tight text-foreground tabular-nums">{pct(good)}<span className="text-primary"> %</span></p>
        </div>
        <p className="mt-2 text-[0.9rem] font-semibold text-muted">dobrá adherence · <span className="font-bold text-foreground">{good} / {total}</span> pacientů</p>
      </div>
      <ul className="mt-5 space-y-2.5" aria-label="Rozpad adherence">
        {rows.map(([l, sub, n, dot]) => (
          <li key={l} className="grid grid-cols-[auto_1fr_auto_3rem] items-center gap-x-3">
            <span aria-hidden="true" className={`size-3 rounded-full ${dot}`} />
            <span className="font-bold text-foreground">{l}{sub && <span className="ml-2 text-[0.8rem] font-medium text-muted">{sub}</span>}</span>
            <span className="font-extrabold tabular-nums">{n}</span>
            <span className="text-right text-[0.88rem] font-semibold text-muted tabular-nums">{pct(n)} %</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export default function Dashboard() {
  const [me, setMe] = useState<{ label: string } | null>(null);
  const [greeting, setGreeting] = useState("Dobrý den,");
  useEffect(() => { // pozdrav podle hodiny až v prohlížeči (Next 16: žádné new Date() při renderu)
    fetch("/api/auth/me", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then(setMe).catch(() => setMe(null))
      .finally(() => setGreeting(GREETING(new Date().getHours())));
  }, []);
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
  const FILTERS: [Filter, string, number | null][] = [
    ["all", "Vše", null], ["high", "Vysoká", count("high")], ["medium", "Střední", count("medium")], ["low", "Nízká", count("low")],
    ["new", "Nováčci na PAP", (alerts ?? []).filter((a) => newIds.has(a.patient_id)).length],
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <p className="text-[1.15rem] font-semibold text-muted">{greeting}</p>
          <h1 className="text-[2.4rem] font-extrabold leading-[1.1] tracking-[-0.03em] text-foreground md:text-[2.9rem]">{me?.label ?? "Přehled"}</h1>
        </div>
        <p className="inline-flex min-h-12 items-center gap-2.5 rounded-2xl border border-line bg-white px-4 font-bold text-foreground shadow-[var(--shadow-card)]">
          <CalendarDays aria-hidden="true" className="size-6 text-primary" />
          {ov ? (ov.today ? `Stav k ${czDate(ov.today)}` : "Aktuální stav") : "Načítám…"}
          <SimDot show={lastSource === "offline" || (!!ov && !ov.today)} />
        </p>
      </header>
      <h2 className="sr-only">Přehled</h2>
      <ErrorBox error={error} />
      <DoctorMessages />

      {ov ? (
        <section aria-label="Souhrn" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard featured={count("high") > 0} tone={count("high") ? "bad" : undefined} label="Vysoká závažnost" value={count("high")} icon={AlertTriangle}
            hint="k vyřízení" delta={{ text: `${nPatients("high")} pacientů`, tone: "bad" }} />
          <KpiCard label="Střední závažnost" value={count("medium")} icon={CircleAlert} tone={count("medium") ? "warn" : undefined}
            hint="k vyřízení" delta={{ text: `${nPatients("medium")} pacientů`, tone: "warn" }} />
          <KpiCard label="Na PAP terapii" value={ov.on_pap} icon={Moon}
            hint={`z ${ov.patients} pacientů`} delta={{ text: `nováčci ${ov.new_on_pap ?? 0}`, tone: "info" }} />
          <KpiCard label="Změna ESS" icon={TrendingDown}
            value={ov.ess_mean_change === null ? "–" : `${ov.ess_mean_change > 0 ? "+" : ""}${ov.ess_mean_change.toLocaleString("cs-CZ")}`}
            hint="bodů na léčbě"
            delta={ov.ess_mean_change !== null ? { text: ov.ess_mean_change < 0 ? "zlepšení" : "zhoršení", tone: ov.ess_mean_change < 0 ? "ok" : "warn" } : undefined} />
        </section>
      ) : !error && <Loading />}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <section id="worklist" aria-labelledby="wl" className="min-w-0 scroll-mt-4 rounded-[var(--radius-card)] border border-line bg-white p-5 shadow-[var(--shadow-card)] md:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="wl" className="flex items-center gap-2.5 text-[1.3rem] font-extrabold tracking-tight">
              Varování k vyřízení
              {alerts && <span className="rounded-full bg-bad-soft px-2.5 py-0.5 text-[0.85rem] font-bold text-bad tabular-nums">{shown.length}</span>}
            </h2>
          </div>
          <div className="mt-3 flex flex-wrap gap-x-6 border-b border-line" role="group" aria-label="Filtr závažnosti">
            {FILTERS.map(([f, l, n]) => (
              <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}
                className={`-mb-px min-h-11 border-b-2 text-[0.95rem] transition ${filter === f ? "border-primary font-bold text-foreground" : "border-transparent font-semibold text-muted hover:text-foreground"}`}>
                {l}{alerts && n !== null ? <span className="ml-1 tabular-nums">({n})</span> : null}
              </button>
            ))}
          </div>
          {!alerts ? <div className="mt-4"><Loading /></div> : shown.length === 0 ? <div className="mt-4"><Empty>Nic k vyřízení. Nová varování se tu objeví samy.</Empty></div> : (
            <>
              {filter === "all" || filter === "new" ? (
                <>
                  <Group title="Vysoká závažnost" rows={clinical.filter((a) => highIds.has(a.patient_id))} onAck={ack} newIds={newIds} names={names} />
                  <Group title="Střední závažnost" rows={clinical.filter((a) => !highIds.has(a.patient_id) && a.severity === "medium")} onAck={ack} newIds={newIds} names={names} />
                  {filter === "new" && <Group title="Nízká závažnost" rows={clinical.filter((a) => a.severity === "low")} onAck={ack} newIds={newIds} names={names} />}
                </>
              ) : <Group rows={clinical} onAck={ack} newIds={newIds} names={names} />}
              {admin.length > 0 && (
                <details className="group mt-5 rounded-2xl border border-line bg-slate-50">
                  <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 font-bold text-foreground [&::-webkit-details-marker]:hidden">
                    <ChevronRight aria-hidden="true" className="size-4 transition-transform group-open:rotate-90" />
                    Administrativa ({admin.length})
                    <span className="font-medium text-muted">nároky na komponenty, blížící se kontroly</span>
                  </summary>
                  <ul className="divide-y divide-line rounded-b-2xl bg-white px-4">
                    {byPatient(admin).map((g) => <PatientAlerts key={g[0].patient_id} rows={g} name={g[0].patient_name ?? nameOr(names, g[0].patient_id, g[0].patient_display)} onAck={ack} isNew={newIds.has(g[0].patient_id)} />)}
                  </ul>
                </details>
              )}
            </>
          )}
        </section>

        <aside className="space-y-6" aria-label="Adherence, dnešní program a co přišlo od pacientů">
          {ov && <AdherenceCard adh={ov.adherence ?? {}} />}
          <TodayAppointments today={ov?.today} />
          <PatientMessagesCard />
          <SubmissionsFeed title="Nové dotazníky od pacientů" limit={5} compact />
        </aside>
      </div>

      <section aria-label="Provoz" className="grid items-start gap-6 lg:grid-cols-2">
        <AidRequests />
        <TelemetryCard limit={4} compact />
      </section>
    </div>
  );
}
