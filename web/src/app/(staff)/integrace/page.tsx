"use client";

// Stránka Integrace (issue #38): přepínač aktivního NIS, odeslání zkušební zprávy, dvě schránky vedle sebe.
// Řešení není svázané s NIS: vše jde přes konektor, tady je to vidět (HL7 v2 vs. FHIR).
import { useCallback, useEffect, useState } from "react";
import { Card } from "@/components/ui";
import { MdtcoreCard } from "@/components/insights";
import { api, type Connector, type InboxItem } from "@/lib/connectors";

const NIS = ["nis-a", "nis-b"] as const;
const text = (p: unknown) => (typeof p === "string" ? p.replace(/\r/g, "\n") : JSON.stringify(p, null, 2));

export default function IntegrationPage() {
  const [conns, setConns] = useState<Connector[]>([]);
  const [sim, setSim] = useState(false);
  const [inbox, setInbox] = useState<Record<string, InboxItem[]>>({ "nis-a": [], "nis-b": [] });
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string>("");

  const refresh = useCallback(async (isSim: boolean) => {
    const [a, b] = await Promise.all(NIS.map((n) => api.inbox(n, isSim).catch(() => [] as InboxItem[])));
    setInbox({ "nis-a": a, "nis-b": b });
  }, []);

  useEffect(() => {
    api.list().then(async (r) => { setConns(r.data); setSim(r.sim); await refresh(r.sim); });
  }, [refresh]);

  const active = conns.find((c) => c.active)?.id;

  async function choose(id: string) {
    setBusy(`set-${id}`);
    try { await api.setActive(id, sim); setConns((cs) => cs.map((c) => ({ ...c, active: c.id === id }))); setMsg(`Aktivní NIS: ${id}`); }
    catch { setMsg("Přepnutí se nepodařilo."); }
    setBusy(null);
  }

  async function send(id: "nis-a" | "nis-b") {
    setBusy(`send-${id}`); setMsg("");
    try { const d = await api.testSend(id, sim); setMsg(`Odesláno do ${id}: ${d.status}`); await refresh(sim); }
    catch { setMsg(`Odeslání do ${id} selhalo.`); }
    setBusy(null);
  }

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="text-[1.85rem] font-bold">Integrace s NIS</h1>
        <p className="mt-1 max-w-3xl text-[15px] text-muted">
          Stejná zpráva, dva různé cíle. Řešení není svázané s konkrétním nemocničním systémem, všechno jde přes konektor.
        </p>
        {sim && <p role="status" className="mt-3 inline-block rounded-lg bg-amber-50 px-3 py-1.5 text-sm font-medium text-amber-900">Backend neodpovídá, běží simulace v prohlížeči.</p>}
      </header>

      <div className="grid gap-4 md:grid-cols-2">
        {conns.map((c) => (
          <Card key={c.id}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-[17px] font-bold">{c.name}</h2>
                <p className="mt-1 text-sm text-muted">{c.description}</p>
              </div>
              {c.active && <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">AKTIVNÍ</span>}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" disabled={c.active || busy !== null} onClick={() => choose(c.id)}
                className="h-11 rounded-lg border border-primary px-4 text-sm font-semibold text-primary hover:bg-surface disabled:cursor-not-allowed disabled:opacity-40">
                Nastavit jako aktivní
              </button>
              <button type="button" disabled={busy !== null} onClick={() => send(c.id)}
                className="h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-white hover:opacity-85 disabled:opacity-50">
                {busy === `send-${c.id}` ? "Odesílám…" : "Odeslat zkušební zprávu"}
              </button>
            </div>
          </Card>
        ))}
      </div>
      <p role="status" aria-live="polite" className="min-h-5 text-sm font-medium text-primary">{msg}</p>
      {active && <p className="-mt-3 text-xs text-muted">Zprávy z editoru se odesílají do aktivního systému: {active.toUpperCase()}.</p>}

      <div className="grid gap-4 lg:grid-cols-2">
        {NIS.map((n) => (
          <Card key={n} title={`Schránka ${n === "nis-a" ? "NIS-A (HL7 v2)" : "NIS-B (FHIR)"}`}>
            {inbox[n].length === 0 && <p className="text-sm text-muted">Zatím nic nedorazilo.</p>}
            <ul className="flex flex-col gap-3">
              {inbox[n].slice(0, 5).map((m) => (
                <li key={m.id} className="rounded-lg border border-line bg-surface p-3">
                  <div className="mb-2 flex flex-wrap justify-between gap-2 text-xs text-muted">
                    <span className="font-semibold text-foreground">{m.patient_id} · {m.content_type}</span>
                    <time>{new Date(m.created_at).toLocaleTimeString("cs-CZ")}</time>
                  </div>
                  <pre tabIndex={0} aria-label="Obsah zprávy" className="max-h-64 overflow-auto whitespace-pre-wrap break-words font-mono text-xs leading-relaxed">{text(m.payload)}</pre>
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>

      <MdtcoreCard />
    </div>
  );
}
