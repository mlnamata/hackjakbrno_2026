"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Button, Card, ErrorBox, Kpi, Loading, alertClass } from "@/components/ui";
import { api, czDate, lastSource, postJson } from "@/lib/api";
import type { Alert, Overview } from "@/lib/types";

const SEV_CS = { high: "vysoká", medium: "střední", low: "nízká" } as const;
const CODE_CS: Record<string, string> = {
  non_use: "Nepoužívá přístroj", low_adherence: "Nízká adherence", residual_ahi: "Vysoké reziduální AHI",
  high_leak: "Vysoký únik", ess_worse: "Zhoršení ESS", entitlement_due: "Nárok na komponenty",
  visit_due: "Blíží se kontrola", missing_data: "Chybí data z cloudu", data_mismatch: "Nesoulad v datech",
};

export default function Dashboard() {
  const [ov, setOv] = useState<Overview | null>(null);
  const [alerts, setAlerts] = useState<Alert[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "high">("all");

  const load = useCallback(() => {
    Promise.all([api<Overview>("/analytics/overview"), api<Alert[]>("/alerts?status=open")])
      .then(([o, a]) => { setOv(o); setAlerts(a); })
      .catch((e: Error) => setError(e.message));
  }, []);
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, [load]);

  async function ack(id: string) {
    try {
      await postJson(`/alerts/${encodeURIComponent(id)}/ack`, { note: "vyřízeno z přehledu" });
      setAlerts((a) => a?.filter((x) => x.id !== id) ?? null);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }

  const shown = (alerts ?? []).filter((a) => filter === "all" || a.severity === "high");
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
      {ov ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Kpi label="Pacienti" value={ov.patients} hint={`na PAP ${ov.on_pap}${ov.new_on_pap ? ` · nováčci ${ov.new_on_pap}` : ""}`} />
          <Kpi label="Otevřená varování" value={ov.open_alerts} tone={ov.open_alerts ? "alert" : "good"} hint="k řešení dnes" />
          <Kpi label="Adherence dobrá" value={`${ov.adherence.good ?? 0}`} hint={`riziko ${ov.adherence.risk ?? 0} · nedostatečná ${ov.adherence.poor ?? 0}`} tone="good" />
          <Kpi label="Změna ESS na léčbě" value={ov.ess_mean_change === null ? "–" : `${ov.ess_mean_change > 0 ? "+" : ""}${ov.ess_mean_change.toLocaleString("cs-CZ")}`} hint="průměr bodů (nižší = lepší)" />
        </div>
      ) : !error && <Loading />}

      <Card title={`Varování k řešení${alerts ? ` (${shown.length})` : ""}`}
        actions={
          <div className="flex gap-1" role="group" aria-label="Filtr závažnosti">
            <Button variant={filter === "all" ? "primary" : "ghost"} onClick={() => setFilter("all")}>Vše</Button>
            <Button variant={filter === "high" ? "primary" : "ghost"} onClick={() => setFilter("high")}>Jen vysoká</Button>
          </div>
        }>
        {!alerts ? <Loading /> : shown.length === 0 ? <p className="text-muted">Nic k řešení.</p> : (
          <ul className="space-y-2">
            {shown.map((a) => (
              <li key={a.id} className={`flex flex-wrap items-center gap-3 rounded-xl border border-line border-l-4 p-3 ${alertClass(a.severity)}`}>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    <Link className="underline-offset-2 hover:underline" href={`/pacienti/${a.patient_id}`}>{a.patient_display}</Link>
                    <span className="ml-2 text-muted">· {CODE_CS[a.code] ?? a.code}</span>
                  </p>
                  <p className="text-[0.95rem]">{a.text}</p>
                </div>
                <span className="text-sm text-muted">závažnost {SEV_CS[a.severity]}</span>
                <Button variant="secondary" onClick={() => ack(a.id)}>Vyřízeno</Button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
