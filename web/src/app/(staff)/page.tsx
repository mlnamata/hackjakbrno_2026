"use client";

// Přehled (docs/24 §3.3) „z větší dálky“: na počítači menší měřítko, nahoře pruh šesti čísel (klikem filtrují
// varování nebo vedou na pacienty), pod ním tři pojmenované zóny: K vyřízení (worklist podle závažnosti), Dnes
// (program, zprávy pacientů) a Od pacientů a z přístrojů. Hlavní úkol je třídit pozornost lékaře.
import Link from "next/link";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, AlertTriangle, CalendarDays, Check, ChevronRight, CircleAlert, ClipboardList, Moon, TrendingDown } from "@/components/icons";
import { Empty, ErrorBox, Loading, linkButton } from "@/components/ui";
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

/** Jeden pacient = jeden řádek: kdo, jeho varování jako štítky (od nejzávažnějšího, každý s „Vyřízeno“), Otevřít. */
function PatientAlerts({ rows, name, onAck, isNew }: { rows: Alert[]; name: string; onAck: (id: string) => void; isNew: boolean }) {
  const a0 = rows[0];
  const ini = initialsOf(name);
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1.5 py-2 md:grid-cols-[auto_13rem_minmax(0,1fr)_auto]" data-testid={`wl-${a0.patient_id}`}>
      <span aria-hidden="true" className={`grid size-8 shrink-0 place-items-center rounded-full font-bold ${ini.length > 2 ? "text-[0.62rem]" : "text-[0.76rem]"} ${AVATAR[a0.severity]}`}>{ini}</span>
      <div className="min-w-0">
        <Link href={`/pacienti/${a0.patient_id}`} className="block truncate text-[0.92rem] font-bold text-foreground underline-offset-2 hover:text-primary hover:underline">{name}</Link>
        <p className="truncate text-[0.76rem] font-medium text-muted">{name !== a0.patient_display && `${a0.patient_display} · `}{czDate(a0.created_at)}{isNew && " · nováček na PAP"}</p>
      </div>
      <ul className="col-span-3 col-start-1 flex flex-wrap gap-1.5 md:col-span-1 md:col-start-3">
        {rows.map((a) => (
          <li key={a.id} className="inline-flex max-w-full items-center gap-1.5 rounded-lg bg-slate-50 py-0.5 pl-2 pr-0.5 text-[0.8rem]" title={a.text}>
            <span className="sr-only">{SEVERITY_LABEL[a.severity]} závažnost:</span>
            <span className={`whitespace-nowrap font-bold ${TXT[a.severity]}`}>{alertLabel(a.code)}</span>
            <span className="min-w-0 truncate text-muted">{a.text}</span>
            <button type="button" onClick={() => onAck(a.id)} aria-label={`Vyřízeno: ${alertLabel(a.code)}, ${name}`} title="Vyřízeno"
              className="grid size-7 shrink-0 place-items-center rounded-md text-primary hover:bg-primary-soft">
              <Check aria-hidden="true" className="size-4" />
            </button>
          </li>
        ))}
      </ul>
      <Link href={`/pacienti/${a0.patient_id}`} className={`${linkButton("secondary")} col-start-3 row-start-1 min-h-8 shrink-0 px-3 text-[0.8rem] md:col-start-4`} aria-label={`Otevřít ${name}`}>Otevřít</Link>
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
  const LIMIT = 10; // pacient = jeden řádek, vejde se jich víc; zbytek na kliknutí
  const visible = all ? groups : groups.slice(0, LIMIT);
  return (
    <div className="mt-2">
      {title && (
        <h3 className="mt-2 flex items-center gap-2 border-b border-line pb-2 text-[0.8rem] font-bold uppercase tracking-wide text-muted">
          <span aria-hidden="true" className={`size-2 rounded-full ${BAR[rows[0].severity]}`} />
          {title}<span className="font-semibold normal-case tracking-normal">· {groups.length} {groups.length === 1 ? "pacient" : groups.length < 5 ? "pacienti" : "pacientů"}, {rows.length} varování</span>
        </h3>
      )}
      <ul className="divide-y divide-line">{visible.map((g) => <PatientAlerts key={g[0].patient_id} rows={g} name={g[0].patient_name ?? nameOr(names, g[0].patient_id, g[0].patient_display)} onAck={onAck} isNew={newIds.has(g[0].patient_id)} />)}</ul>
      {groups.length > LIMIT && (
        <button type="button" onClick={() => setAll((v) => !v)} aria-expanded={all}
          className="mt-1 flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-slate-50 text-[0.88rem] font-bold text-primary hover:bg-primary-soft">
          {all ? "Zobrazit méně" : `Zobrazit všech ${groups.length} pacientů`}
          <ChevronRight aria-hidden="true" className={`size-4 transition-transform ${all ? "-rotate-90" : "rotate-90"}`} />
        </button>
      )}
    </div>
  );
}

type TileTone = "bad" | "warn" | "ok" | "info" | undefined;
const TILE_TONE: Record<string, string> = { bad: "text-bad", warn: "text-warn", ok: "text-ok", info: "text-primary" };
const TILE_RING: Record<string, string> = { bad: "border-bad bg-bad-soft", warn: "border-warn bg-warn-soft" };

/** Jedno číslo v souhrnném pruhu: popisek, hodnota, drobná poznámka. Klik filtruje worklist nebo vede jinam. */
function Tile({ label, value, sub, tone, alarm, icon: Icon, onClick, href, active, children }: {
  label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: TileTone; alarm?: boolean; icon?: React.ComponentType<{ className?: string }>;
  onClick?: () => void; href?: string; active?: boolean; children?: React.ReactNode;
}) {
  const cls = `flex min-h-[5.25rem] w-full flex-col rounded-xl border px-3.5 py-2.5 text-left transition hover:border-primary ${
    alarm && tone ? TILE_RING[tone] : "border-line bg-white"} ${active ? "ring-2 ring-primary" : ""} shadow-[var(--shadow-card)]`;
  const body = (
    <>
      <span className="flex items-center gap-1.5 text-[0.78rem] font-semibold text-muted">
        {Icon && <Icon aria-hidden="true" className={`size-4 ${tone ? TILE_TONE[tone] : "text-primary"}`} />}{label}
      </span>
      <span className={`mt-0.5 text-[1.6rem] font-extrabold leading-tight tracking-tight tabular-nums ${tone ? TILE_TONE[tone] : "text-foreground"}`}>{value}</span>
      {children}
      {sub && <span className="mt-auto text-[0.75rem] font-medium text-muted">{sub}</span>}
    </>
  );
  if (href) return <Link href={href} className={cls}>{body}</Link>;
  if (onClick) return <button type="button" onClick={onClick} aria-pressed={active} className={cls}>{body}</button>;
  return <div className={cls}>{body}</div>;
}

/** Adherence k PAP jako tenký pruh ze tří barev (dobrá / riziko / nedostatečná). */
function AdherenceBar({ adh }: { adh: Record<string, number> }) {
  const good = adh.good ?? 0, risk = adh.risk ?? 0, poor = adh.poor ?? 0;
  const total = good + risk + poor || 1;
  const seg = [[good, "bg-ok", "dobrá"], [risk, "bg-warn", "riziko"], [poor, "bg-bad", "nedostatečná"]] as const;
  return (
    <span className="mt-1 flex h-2 w-full overflow-hidden rounded-full bg-slate-100" role="img"
      aria-label={`Adherence: dobrá ${good}, riziko ${risk}, nedostatečná ${poor}`}>
      {seg.map(([n, c, l]) => n > 0 && <span key={l} className={c} style={{ width: `${(n / total) * 100}%` }} />)}
    </span>
  );
}

/** Nadpis zóny přehledu: pomáhá se zorientovat na první pohled. */
function Zone({ title, children, className = "", id }: { title: string; children: React.ReactNode; className?: string; id?: string }) {
  return (
    <section aria-label={title} id={id} className={`min-w-0 scroll-mt-4 ${className}`}>
      <h2 className="mb-2 text-[0.78rem] font-bold uppercase tracking-wide text-muted">{title}</h2>
      {children}
    </section>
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

  const pickFilter = (f: Filter) => {
    setFilter((cur) => (cur === f ? "all" : f));
    document.getElementById("worklist")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const adh = ov?.adherence ?? {};
  const adhTotal = (adh.good ?? 0) + (adh.risk ?? 0) + (adh.poor ?? 0);
  const adhPct = adhTotal ? Math.round(((adh.good ?? 0) / adhTotal) * 100) : null;

  return (
    <div className="space-y-5 lg:[zoom:0.9]">
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <h1 className="min-w-0 text-[1.6rem] font-extrabold leading-tight tracking-[-0.02em] text-foreground">
          <span className="font-semibold text-muted">{greeting}</span> {me?.label ?? "Přehled"}
        </h1>
        <p className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-line bg-white px-3 text-[0.9rem] font-bold text-foreground shadow-[var(--shadow-card)]">
          <CalendarDays aria-hidden="true" className="size-5 text-primary" />
          {ov ? (ov.today ? `Stav k ${czDate(ov.today)}` : "Aktuální stav") : "Načítám…"}
          <SimDot show={lastSource === "offline" || (!!ov && !ov.today)} />
        </p>
      </header>
      <ErrorBox error={error} />
      <DoctorMessages />

      {ov ? (
        <section aria-label="Souhrn" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <Tile label="Vysoká závažnost" value={count("high")} icon={AlertTriangle} tone={count("high") ? "bad" : undefined} alarm={count("high") > 0}
            sub={`${nPatients("high")} pacientů · filtrovat`} onClick={() => pickFilter("high")} active={filter === "high"} />
          <Tile label="Střední závažnost" value={count("medium")} icon={CircleAlert} tone={count("medium") ? "warn" : undefined}
            sub={`${nPatients("medium")} pacientů · filtrovat`} onClick={() => pickFilter("medium")} active={filter === "medium"} />
          <Tile label="Administrativa" value={count("low")} icon={ClipboardList} tone="info"
            sub="nároky, blížící se kontroly" onClick={() => pickFilter("low")} active={filter === "low"} />
          <Tile label="Na PAP terapii" value={ov.on_pap} icon={Moon} sub={`z ${ov.patients} · nováčci ${ov.new_on_pap ?? 0}`} href="/pacienti" />
          <Tile label="Dobrá adherence" value={adhPct === null ? "–" : `${adhPct} %`} icon={Activity} tone={adhPct === null ? undefined : adhPct >= 70 ? "ok" : "warn"}
            sub={`${adh.good ?? 0} / ${adhTotal} pacientů, 30 dní`} href="/pacienti"><AdherenceBar adh={adh} /></Tile>
          <Tile label="Změna ESS na léčbě" icon={TrendingDown}
            value={ov.ess_mean_change === null ? "–" : `${ov.ess_mean_change > 0 ? "+" : ""}${ov.ess_mean_change.toLocaleString("cs-CZ")}`}
            tone={ov.ess_mean_change === null ? undefined : ov.ess_mean_change < 0 ? "ok" : "warn"}
            sub={ov.ess_mean_change === null ? "bez dat" : ov.ess_mean_change < 0 ? "bodů, zlepšení" : "bodů, zhoršení"} />
        </section>
      ) : !error && <Loading />}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_23rem]">
        <Zone title="K vyřízení" id="worklist">
          <div className="rounded-[var(--radius-card)] border border-line bg-white px-4 pb-3 pt-3 shadow-[var(--shadow-card)]">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-line">
              <h3 id="wl" className="flex items-center gap-2 text-[1.05rem] font-extrabold tracking-tight">
                Varování
                {alerts && <span className="rounded-full bg-bad-soft px-2 py-0.5 text-[0.78rem] font-bold text-bad tabular-nums">{shown.length}</span>}
              </h3>
              <div className="flex flex-wrap gap-x-4" role="group" aria-label="Filtr závažnosti">
                {FILTERS.map(([f, l, n]) => (
                  <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}
                    className={`-mb-px min-h-10 border-b-2 text-[0.86rem] transition ${filter === f ? "border-primary font-bold text-foreground" : "border-transparent font-semibold text-muted hover:text-foreground"}`}>
                    {l}{alerts && n !== null ? <span className="ml-1 tabular-nums">({n})</span> : null}
                  </button>
                ))}
              </div>
            </div>
            {!alerts ? <div className="mt-3"><Loading /></div> : shown.length === 0 ? <div className="mt-3"><Empty>Nic k vyřízení. Nová varování se tu objeví samy.</Empty></div> : (
              <>
                {filter === "all" || filter === "new" ? (
                  <>
                    <Group title="Vysoká závažnost" rows={clinical.filter((a) => highIds.has(a.patient_id))} onAck={ack} newIds={newIds} names={names} />
                    <Group title="Střední závažnost" rows={clinical.filter((a) => !highIds.has(a.patient_id) && a.severity === "medium")} onAck={ack} newIds={newIds} names={names} />
                    {filter === "new" && <Group title="Nízká závažnost" rows={clinical.filter((a) => a.severity === "low")} onAck={ack} newIds={newIds} names={names} />}
                  </>
                ) : <Group rows={clinical} onAck={ack} newIds={newIds} names={names} />}
                {admin.length > 0 && (
                  <details className="group mt-3 rounded-xl border border-line bg-slate-50">
                    <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 px-3 text-[0.9rem] font-bold text-foreground [&::-webkit-details-marker]:hidden">
                      <ChevronRight aria-hidden="true" className="size-4 transition-transform group-open:rotate-90" />
                      Administrativa ({admin.length})
                      <span className="font-medium text-muted">nároky na komponenty, blížící se kontroly</span>
                    </summary>
                    <ul className="divide-y divide-line rounded-b-xl bg-white px-3">
                      {byPatient(admin).map((g) => <PatientAlerts key={g[0].patient_id} rows={g} name={g[0].patient_name ?? nameOr(names, g[0].patient_id, g[0].patient_display)} onAck={ack} isNew={newIds.has(g[0].patient_id)} />)}
                    </ul>
                  </details>
                )}
              </>
            )}
          </div>
        </Zone>

        <Zone title="Dnes" className="space-y-4">
          <TodayAppointments today={ov?.today} />
          <PatientMessagesCard />
        </Zone>
      </div>

      <Zone title="Od pacientů a z přístrojů">
        <div className="grid items-start gap-4 lg:grid-cols-3">
          <SubmissionsFeed title="Nové dotazníky" limit={5} compact />
          <AidRequests />
          <TelemetryCard limit={4} compact />
        </div>
      </Zone>
    </div>
  );
}
