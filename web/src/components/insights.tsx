"use client";

// Doplňky nad backendem Claude-1: ušetřený čas (#46), telemetrie 25268 (#44), podobní pacienti a hledání ve zprávách
// přes IRIS Vector Search (#47), most do MDTcore (#18). Když roli chybí oprávnění (403, sestra) nebo backend
// neodpovídá, karta se nevykreslí: nic z toho není nutné pro hlavní tok.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Button, Card, ErrorBox, Loading, SeverityBadge, AdherenceBadge } from "@/components/ui";
import { ApiError, api, czDate, fmt, postJson } from "@/lib/api";
import type { AdherenceCategory, Severity } from "@/lib/types";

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

const hm = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`);

// ---- #46 Počítadlo ušetřeného času ----
type TimeSaved = { minutes: number; counts: Record<string, number>; by_activity: Record<string, number>;
  assumptions: { labels: Record<string, string> } };

export function TimeSavedTile() {
  const today = useApi<TimeSaved>("/analytics/time-saved?period=today", 15000);
  const all = useApi<TimeSaved>("/analytics/time-saved?period=all", 60000);
  if (today.hidden || !today.data) return null;
  const t = today.data;
  const parts = Object.entries(t.counts).filter(([, n]) => n > 0);
  return (
    <div className="rounded-lg border border-line bg-white p-4" aria-live="polite">
      <p className="text-sm text-muted">Dnes ušetřeno administrativy</p>
      <p className="mt-1 text-3xl font-semibold tabular-nums text-emerald-700">{hm(t.minutes)}</p>
      <p className="mt-1 text-sm text-muted">
        {parts.length === 0 ? "zatím žádná akce dnes" : parts.map(([k, n]) => `${t.assumptions.labels[k] ?? k} ×${n}`).join(" · ")}
      </p>
      {all.data && <p className="mt-1 text-xs text-muted">celkem {hm(all.data.minutes)} · základ 20 min/pacient (FN Brno)</p>}
    </div>
  );
}

// ---- #44 Telemetrie 25268 ----
type TeleCandidate = { patient_id: string; patient_display: string; nights: number; last_data: string;
  summary: { pct_ge4h: number; category: AdherenceCategory; ahi_mean: number | null }; alerts: string[]; note: string };

export function TelemetryCard({ limit = 5 }: { limit?: number }) {
  const { data, hidden, reload } = useApi<TeleCandidate[]>("/telemetry/eligible");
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
    <Card title={`Telemetrie 25268 k vykázání (${data.length})`}
      actions={<span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-amber-200">návrh, podmínky ověřit</span>}>
      <ErrorBox error={error} />
      {data.length === 0 ? <p className="text-muted">Nikdo k vykázání.</p> : (
        <ul className="divide-y divide-line">
          {data.slice(0, limit).map((c) => (
            <li key={c.patient_id} className="flex flex-wrap items-center gap-3 py-2">
              <Link href={`/pacienti/${c.patient_id}`} className="inline-flex min-h-11 min-w-40 items-center font-medium text-primary hover:underline">{c.patient_display}</Link>
              <AdherenceBadge c={c.summary.category} pct={c.summary.pct_ge4h} />
              <span className="text-sm text-muted">{c.nights} nocí s daty, rAHI {fmt(c.summary.ahi_mean)}</span>
              <Button variant="secondary" className="ml-auto" disabled={busy === c.patient_id} onClick={() => record(c.patient_id)}>
                {busy === c.patient_id ? "Ukládám…" : "Zaznamenat kontrolu"}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {data.length > limit && <p className="mt-2 text-sm text-muted">a dalších {data.length - limit}</p>}
    </Card>
  );
}

// ---- #47 Podobní pacienti (IRIS Vector Search) ----
type Similar = { engine: string; results: { patient_id: string; patient_display: string; score: number; severity: Severity;
  ahi_diag: number | null; adherence_30d_pct: number | null; adherence_category: AdherenceCategory }[] };

export function SimilarPatients({ patientId }: { patientId: string }) {
  const { data, hidden } = useApi<Similar>(`/search/similar?patient_id=${encodeURIComponent(patientId)}&top=5`);
  if (hidden) return null;
  return (
    <Card title="Podobní pacienti" actions={data && <EngineBadge engine={data.engine} />}>
      {!data ? <Loading /> : (
        <ul className="divide-y divide-line">
          {data.results.map((r) => (
            <li key={r.patient_id} className="flex flex-wrap items-center gap-2 py-2">
              <Link href={`/pacienti/${r.patient_id}`} className="inline-flex min-h-11 min-w-40 items-center font-medium text-primary hover:underline">{r.patient_display}</Link>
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

// ---- #47 Hledání ve zprávách ----
type Hit = { id: string; patient_id: string; patient_display: string; date: string; title: string; text: string; score: number };

export function ReportSearch() {
  const [q, setQ] = useState("vysoký únik maska");
  const [res, setRes] = useState<{ engine: string; results: Hit[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function search(e?: React.FormEvent) {
    e?.preventDefault();
    if (q.trim().length < 2) return;
    setBusy(true);
    setError(null);
    try { setRes(await api(`/search/reports?q=${encodeURIComponent(q.trim())}&top=5`)); }
    catch (err) { setError(err instanceof ApiError && err.status === 403 ? "Hledání ve zprávách je jen pro lékaře." : String(err)); }
    finally { setBusy(false); }
  }
  return (
    <Card title="Hledání ve zprávách" actions={res && <EngineBadge engine={res.engine} />}>
      <form onSubmit={search} className="flex flex-wrap gap-2">
        <label className="sr-only" htmlFor="report-q">Hledaný text</label>
        <input id="report-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="např. únik kolem masky, modem nepřenáší data"
          className="min-h-11 flex-1 rounded-lg border border-line px-3" />
        <Button type="submit" disabled={busy}>{busy ? "Hledám…" : "Hledat"}</Button>
      </form>
      <ErrorBox error={error} />
      {res && (res.results.length === 0 ? <p className="mt-3 text-muted">Nic nenalezeno.</p> : (
        <ul className="mt-3 space-y-2">
          {res.results.map((h) => (
            <li key={h.id} className="rounded-lg bg-surface p-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Link href={`/pacienti/${h.patient_id}`} className="inline-flex min-h-11 items-center font-medium text-primary hover:underline">{h.patient_display}</Link>
                <span className="text-muted">{h.title} · {czDate(h.date)}</span>
                <span className="ml-auto tabular-nums text-muted">shoda {Math.round(h.score * 100)} %</span>
              </div>
              <p className="mt-1 line-clamp-3 text-[0.95rem]">{h.text}</p>
            </li>
          ))}
        </ul>
      ))}
    </Card>
  );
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
      <p className="text-sm text-muted">Souhrn spánku jako komorbidita: OSA, AHI, ESS, adherence k PAP, přístroj. Cíl: {info.data.target}.</p>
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
