"use client";

// Doplňky nad backendem Claude-1: telemetrie 25268 (#44), podobní pacienti
// přes IRIS Vector Search (#47), most do MDTcore (#18). Když roli chybí oprávnění (403, sestra) nebo backend
// neodpovídá, karta se nevykreslí: nic z toho není nutné pro hlavní tok.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Button, Card, Empty, ErrorBox, Loading, SeverityBadge, AdherenceBadge } from "@/components/ui";
import { ApiError, api, fmt, postJson } from "@/lib/api";
import type { AdherenceCategory, Severity } from "@/lib/types";
import { canDoctorCards, useRole } from "@/lib/role";
import { PatientName } from "@/lib/patient-names";
import { SimDot } from "@/components/sim-dot";

function useApi<T>(path: string | null, refreshMs = 0) {
  const [data, setData] = useState<T | null>(null);
  const [hidden, setHidden] = useState(false);
  const load = useCallback(() => {
    if (!path) return;
    api<T>(path).then(setData).catch((e) => {
      if (e instanceof ApiError && (e.status === 403 || e.status === 503 || e.status === 404)) setHidden(true);
    });
  }, [path]);
  useEffect(() => {
    load();
    if (!refreshMs) return;
    const t = setInterval(load, refreshMs);
    return () => clearInterval(t);
  }, [load, refreshMs]);
  return { data, hidden, reload: load };
}

// ---- #44 Telemetrie 25268 ----
type TeleCandidate = { patient_id: string; patient_display: string; nights: number; last_data: string;
  summary: { pct_ge4h: number; category: AdherenceCategory; ahi_mean: number | null }; alerts: string[]; note: string };

export function TelemetryCard({ limit = 5, compact = false }: { limit?: number; compact?: boolean }) {
  const allowed = canDoctorCards(useRole()); // sestra telemetrii nevidí, API by vrátilo 403
  const { data, hidden, reload } = useApi<TeleCandidate[]>(allowed ? "/telemetry/eligible" : null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (hidden || !data) return null;
  async function record(pid: string) {
    setBusy(pid);
    setError(null);
    try {
      await postJson(`/telemetry/${pid}/record`, { note: "potvrzeno z přehledu" });
      reload();
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(null); }
  }
  return (
    <Card title={`Telemetrie k vykázání (${data.length})`} description="výkon 25268, návrh, podmínky VZP ověřit">
      <ErrorBox error={error} />
      {data.length === 0 ? <Empty>Nikdo k vykázání.</Empty> : (
        <ul className="divide-y divide-line">
          {data.slice(0, limit).map((c) => (
            <li key={c.patient_id} className={`flex flex-wrap items-center gap-x-3 gap-y-1 py-2 ${compact ? "" : "sm:flex-nowrap"}`}>
              <Link href={`/pacienti/${c.patient_id}`} className={`inline-flex min-h-8 items-center font-semibold text-foreground hover:text-primary hover:underline ${compact ? "basis-full" : "min-w-40"}`}><PatientName id={c.patient_id} display={c.patient_display} /></Link>
              <AdherenceBadge c={c.summary.category} pct={c.summary.pct_ge4h} />
              {!compact && <span className="text-[0.9rem] text-muted">{c.nights} nocí s daty, reziduální AHI {fmt(c.summary.ahi_mean)}</span>}
              <Button variant={compact ? "ghost" : "secondary"} size="sm" className="ml-auto" disabled={busy === c.patient_id} onClick={() => record(c.patient_id)}>
                {busy === c.patient_id ? "Ukládám…" : compact ? "Zaznamenat" : "Zaznamenat kontrolu"}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {data.length > limit && <p className="mt-2 text-[0.88rem] text-muted">a dalších {data.length - limit}</p>}
    </Card>
  );
}

// ---- #47 Podobní pacienti (IRIS Vector Search) ----
type Similar = { engine: string; results: { patient_id: string; patient_display: string; score: number; severity: Severity;
  ahi_diag: number | null; adherence_30d_pct: number | null; adherence_category: AdherenceCategory }[] };

export function SimilarPatients({ patientId }: { patientId: string }) {
  const allowed = canDoctorCards(useRole());
  const { data, hidden } = useApi<Similar>(allowed ? `/search/similar?patient_id=${encodeURIComponent(patientId)}&top=5` : null);
  if (hidden || !allowed) return null;
  return (
    <Card title="Podobní pacienti" actions={data && <EngineBadge engine={data.engine} />}>
      {!data ? <Loading /> : (
        <ul className="divide-y divide-line">
          {data.results.map((r) => (
            <li key={r.patient_id} className="flex flex-wrap items-center gap-2 py-2">
              <Link href={`/pacienti/${r.patient_id}`} className="inline-flex min-h-11 min-w-40 items-center font-medium text-primary hover:underline"><PatientName id={r.patient_id} display={r.patient_display} /></Link>
              <SeverityBadge s={r.severity} />
              <AdherenceBadge c={r.adherence_category} pct={r.adherence_30d_pct} />
              <span className="ml-auto text-sm tabular-nums text-muted">shoda {Math.round(r.score * 100)} %</span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-xs text-muted">Podle věku, BMI, AHI, ESS, adherence a komorbidit (kosinová podobnost v IRIS).</p>
    </Card>
  );
}

function EngineBadge({ engine }: { engine: string }) {
  return <span className="rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-medium text-primary">
    {engine === "iris" ? "IRIS Vector Search" : "výpočet v aplikaci"}</span>;
}

// ---- #18 Most do MDTcore ----
type MdtInfo = { target: string; patient_map: Record<string, string> };
type MdtDelivery = { id: number; created_at: string; patient_id: string; status: string; payload: string };

export function MdtcoreCard() {
  const info = useApi<MdtInfo>("/connectors/mdtcore");
  const inbox = useApi<MdtDelivery[]>("/sim/mdtcore/inbox?limit=5");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (info.hidden || !info.data) return null;
  async function send(pid: string) {
    setBusy(pid);
    setError(null);
    try { await postJson(`/connectors/mdtcore/send?patient_id=${pid}`, {}); inbox.reload(); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(null); }
  }
  const pairs = Object.entries(info.data.patient_map);
  return (
    <Card title="MDTcore (onkologické konzilium, FHIR R4)">
      <p className="text-sm text-muted">Souhrn spánku jako komorbidita: OSA, AHI, ESS, adherence k PAP, přístroj. Cíl: {info.data.target === "simulátor" ? <>testovací schránka<SimDot show /></> : info.data.target}.</p>
      <ErrorBox error={error} />
      <div className="mt-3 flex flex-wrap gap-2">
        {pairs.map(([s, m]) => (
          <Button key={s} variant="secondary" disabled={busy === s} onClick={() => send(s)}>
            {busy === s ? "Odesílám…" : `Poslat ${s} → ${m}`}
          </Button>
        ))}
      </div>
      {inbox.data && inbox.data.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm">
          {inbox.data.map((d) => (
            <li key={d.id} className="flex gap-2">
              <span className="text-muted">{new Date(d.created_at).toLocaleTimeString("cs-CZ")}</span>
              <span>{d.patient_id}</span>
              <span className={d.status === "delivered" ? "text-emerald-700" : "text-red-700"}>{d.status === "delivered" ? "doručeno" : d.status}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
