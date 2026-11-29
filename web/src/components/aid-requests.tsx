"use client";

// Žádosti pacientů o pomůcky a komponenty z mobilní aplikace (#64). Sestra je označí jako připravené, vyřízené
// nebo nevyřiditelné; pacient vidí stav v aplikaci. Obnovuje se každých 10 s.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Button, Card, Empty, Pill } from "@/components/ui";
import { api, czDate, postJson } from "@/lib/api";
import { noteOwnAidChange } from "@/lib/aid-own-changes";
import { nameOr, usePatientNames } from "@/lib/patient-names";

type Last = { date: string; size: string | null; product: string | null; number: string | null } | null;
type Req = { id: number; patient_id: string; patient_display: string; created_at: string; updated_at: string; components: string[]; labels: string[];
  note: string | null; status: "open" | "ready" | "done" | "rejected"; status_label: string; reason: string | null;
  entitled: Record<string, boolean>; due?: Record<string, string | null>;
  details?: Record<string, { same_as_last: boolean; last: Last }> };

// hloubka výpisu: které žádosti (aktivní / za období / všechny) a jak podrobně
const SCOPES = [{ id: "active", label: "Aktivní" }, { id: "30", label: "30 dní" }, { id: "90", label: "90 dní" }, { id: "all", label: "Vše" }] as const;
type Scope = (typeof SCOPES)[number]["id"];
const query = (s: Scope) => (s === "active" ? "" : s === "all" ? "?status=all" : `?status=all&days=${s}`);
const lastText = (l: NonNullable<Last>) => [l.product, l.size ? `vel. ${l.size}` : null].filter(Boolean).join(", ") || "předepsáno";

export function AidRequests() {
  const names = usePatientNames();
  const [rows, setRows] = useState<Req[] | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [scope, setScope] = useState<Scope>("active");
  const [full, setFull] = useState(false);
  const load = useCallback(() => api<Req[]>(`/component-requests${query(scope)}`).then(setRows).catch(() => setRows((r) => r ?? [])), [scope]);
  useEffect(() => { load(); const t = setInterval(load, 10_000); return () => clearInterval(t); }, [load]);

  const [rejecting, setRejecting] = useState<number | null>(null);
  const [reason, setReason] = useState("");
  async function set(id: number, status: string, why?: string) {
    setBusy(id);
    noteOwnAidChange(id, status); // toast „změna stavu žádosti“ ji v tomto okně nehlásí
    try { await postJson(`/component-requests/${id}/status`, { status, ...(why ? { reason: why } : {}) }); } catch { /* další načtení ukáže skutečný stav */ }
    setBusy(null); setRejecting(null); setReason(""); load();
  }

  return (
    <Card title={`Žádosti o pomůcky${rows?.length ? ` (${rows.length})` : ""}`} description="z mobilní aplikace pacientů">
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2" data-testid="aid-depth">
        <div role="radiogroup" aria-label="Které žádosti" className="inline-flex rounded-lg border border-line bg-white p-1">
          {SCOPES.map((o) => (
            <button key={o.id} type="button" role="radio" aria-checked={scope === o.id} onClick={() => { setScope(o.id); setRows(null); }}
              className={`min-h-9 rounded-md px-3 text-[0.88rem] font-semibold ${scope === o.id ? "bg-primary text-white" : "text-muted hover:text-foreground"}`}>{o.label}</button>
          ))}
        </div>
        <label className="inline-flex min-h-9 items-center gap-2 text-[0.9rem] font-semibold">
          <input type="checkbox" checked={full} onChange={(e) => setFull(e.target.checked)} className="size-4" data-testid="aid-full" />Podrobně (poslední předpis, nárok, historie)
        </label>
      </div>
      {rows === null ? <p className="text-muted">Načítám…</p> : rows.length === 0 ? <Empty>{scope === "active" ? "Žádné otevřené žádosti." : "Za zvolené období žádné žádosti."}</Empty> : (
        <ul className="divide-y divide-line" data-testid="aid-inbox">
          {rows.map((r) => (
            <li key={r.id} className="py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <Link href={`/pacienti/${r.patient_id}`} className="font-semibold underline underline-offset-2 hover:text-primary">{nameOr(names, r.patient_id, r.patient_display)}</Link>
                <span className="text-[0.85rem] text-muted">{czDate(r.created_at)}</span>
              </div>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {r.components.map((c, i) => <Pill key={c} tone={r.entitled[c] ? "ok" : "warn"}>{r.labels[i]}{r.entitled[c] ? "" : " · bez nároku"}</Pill>)}
                {r.status !== "open" && <Pill tone={r.status === "rejected" ? "warn" : r.status === "ready" ? "info" : "neutral"}>{r.status_label}</Pill>}
              </div>
              {r.note && <p className="mt-1 text-[0.92rem] text-muted">„{r.note}“</p>}
              {full && (
                <ul className="mt-2 space-y-0.5 text-[0.88rem]" data-testid={`aid-detail-${r.id}`}>
                  {r.components.map((c, i) => {
                    const d = r.details?.[c];
                    return (
                      <li key={c}><strong className="font-semibold capitalize">{r.labels[i]}</strong>: {d?.last
                        ? <>{d.same_as_last ? "stejné jako minule" : <span className="font-semibold text-warn">chce jinou velikost nebo typ</span>} · naposledy {lastText(d.last)} ({czDate(d.last.date)}{d.last.number ? `, ${d.last.number}` : ""})</>
                        : <span className="text-muted">bez předchozího předpisu</span>}
                        {" · "}{r.entitled[c] ? "nárok je" : r.due?.[c] ? `nárok od ${czDate(r.due[c])}` : "bez nároku"}</li>
                    );
                  })}
                  <li className="text-muted">Podáno {czDate(r.created_at)}{r.updated_at !== r.created_at ? `, změněno ${czDate(r.updated_at)}` : ""}{r.reason ? ` · důvod: ${r.reason}` : ""}</li>
                </ul>
              )}
              {(r.status === "open" || r.status === "ready") && <div className="mt-2 flex flex-wrap gap-2">
                {r.status === "open" && (
                  <Link href={`/pacienti/${r.patient_id}/objednavka?komponenty=${r.components.join(",")}&zadost=${r.id}`} data-testid={`aid-order-${r.id}`}
                    className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 text-[0.95rem] font-semibold text-white hover:brightness-110">Vytvořit ePoukaz</Link>
                )}
                <Link href={`/pomucky?pacient=${r.patient_id}&zadost=${r.id}`} className="inline-flex min-h-11 items-center rounded-md px-4 text-[0.95rem] font-semibold text-primary ring-1 ring-inset ring-line hover:bg-primary-soft">Předepsat z katalogu</Link>
                {r.status === "open" && <Button variant="secondary" disabled={busy === r.id} onClick={() => set(r.id, "ready")}>Připraveno</Button>}
                <Button variant="secondary" disabled={busy === r.id} onClick={() => set(r.id, "done")}>Vyřízeno</Button>
                <Button variant="ghost" disabled={busy === r.id} onClick={() => { setRejecting(r.id); setReason(""); }}>Nelze vyřídit</Button>
              </div>}
              {rejecting === r.id && (
                <div className="mt-2 flex flex-wrap items-end gap-2" data-testid={`aid-reject-${r.id}`}>
                  <label className="min-w-60 flex-1 text-sm font-semibold">Důvod pro pacienta (uvidí ho v aplikaci)
                    <input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} className="mt-1 h-11 w-full rounded-md border border-line bg-surface px-3 font-normal" />
                  </label>
                  <Button disabled={!reason.trim() || busy === r.id} onClick={() => set(r.id, "rejected", reason.trim())}>Odeslat pacientovi</Button>
                  <Button variant="ghost" onClick={() => setRejecting(null)}>Zrušit</Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
