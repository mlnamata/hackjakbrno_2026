"use client";

// Dotazníky mezi kontrolami (docs/29): pacient na PAP dostává každých 90 dní SMS s odkazem na dotazník spavosti
// v aplikaci. Lékař tu u kontroly vidí celý rok: každé kolo (ESS, adherence a reziduální AHI za 30 nocí před ním),
// nevyplněná kola a nálezy. Nálezy počítá backend deterministicky (app/domain/followup.py), nejde o AI.
import { useCallback, useEffect, useState } from "react";
import { LineSeries } from "@/components/charts";
import { Button, Card, Pill, alertClass } from "@/components/ui";
import { ApiError, api, czDate, fmt, postJson } from "@/lib/api";
import { useRole } from "@/lib/role";

type Round = { due: string; sent_at: string | null; ess: number | null; ess_date: string | null;
  status: "answered" | "open" | "missed"; adherence_pct: number | null; ahi: number | null };
type Followup = { interval_days: number; enabled: boolean; therapy_start: string | null; next_round: string | null;
  rounds: Round[]; ess_year: { date: string; score: number }[];
  findings: { code: string; severity: "high" | "medium" | "low" | "info"; text: string }[] };

const STATUS: Record<Round["status"], [string, "ok" | "warn" | "neutral"]> = {
  answered: ["vyplněno", "ok"], open: ["čeká na odpověď", "neutral"], missed: ["nevyplněno", "warn"],
};
const SEND_ERR: Record<string, string> = {
  no_contact: "Pacient nemá telefon se souhlasem se SMS. Doplňte ho v kartě Kontakt.",
  public_base_url_missing: "Server nemá nastavenou veřejnou adresu (PUBLIC_BASE_URL), SMS by nenesla odkaz.",
};

export function PatientFollowup({ patientId }: { patientId: string }) {
  const role = useRole();
  const [d, setD] = useState<Followup | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => { api<Followup>(`/patients/${patientId}/followup`).then(setD).catch(() => setD(null)); }, [patientId]);
  useEffect(load, [load]);

  async function send() {
    setBusy(true); setMsg(null);
    try {
      await postJson(`/patients/${patientId}/followup/send`, {});
      setMsg({ ok: true, text: "Odkaz na dotazník odešel pacientovi SMS." });
      load();
    } catch (e) {
      setMsg({ ok: false, text: SEND_ERR[e instanceof ApiError ? e.message : ""] ?? "SMS se nepodařilo odeslat." });
    }
    setBusy(false);
  }

  if (!d || !d.enabled) return null;
  const answered = d.rounds.filter((r) => r.status === "answered").length;
  return (
    <Card title="Dotazníky mezi kontrolami"
      description={`Pacient dostává odkaz na dotazník spavosti každých ${d.interval_days} dní od začátku terapie (${czDate(d.therapy_start)}). Posledních 12 měsíců: vyplněno ${answered} z ${d.rounds.length} kol, další kolo ${czDate(d.next_round)}.`}
      actions={role && role !== "demo" ? <Button variant="secondary" size="sm" disabled={busy} onClick={send}>Poslat dotazník teď</Button> : undefined}>
      <div data-testid="followup">
        {msg && <p role={msg.ok ? "status" : "alert"} className={`mb-3 text-[0.92rem] font-medium ${msg.ok ? "text-ok" : "text-bad"}`}>{msg.text}</p>}
        {d.findings.length > 0 && (
          <ul className="mb-4 space-y-2" aria-label="Nálezy za rok">
            {d.findings.map((f) => (
              <li key={f.code} className={`rounded-lg border-l-4 px-4 py-2 ${f.severity === "info" ? "border-ok bg-ok-soft" : alertClass(f.severity)}`}>{f.text}</li>
            ))}
          </ul>
        )}
        {d.ess_year.length > 0 && (
          <div className="mb-4 max-w-2xl">
            <LineSeries label="ESS za posledních 12 měsíců" unit="b." refLine={11}
              points={d.ess_year.map((x) => ({ date: x.date, value: x.score }))} />
          </div>
        )}
        {d.rounds.length === 0 ? (
          <p className="text-muted">První kolo bude {czDate(d.next_round)}.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-[0.92rem]">
              <thead>
                <tr className="border-b border-line text-[0.75rem] uppercase tracking-wide text-muted">
                  <th className="py-2 pr-3 font-medium">Kolo</th><th className="py-2 pr-3 font-medium">Stav</th>
                  <th className="py-2 pr-3 font-medium">ESS</th><th className="py-2 pr-3 font-medium">Adherence</th>
                  <th className="py-2 font-medium">Reziduální AHI</th>
                </tr>
              </thead>
              <tbody>
                {d.rounds.map((r) => (
                  <tr key={r.due} className="border-b border-line">
                    <td className="py-2 pr-3 tabular-nums">{czDate(r.due)}{r.sent_at && <span className="block text-[0.78rem] text-muted">SMS {czDate(r.sent_at)}</span>}</td>
                    <td className="py-2 pr-3"><Pill tone={STATUS[r.status][1]}>{STATUS[r.status][0]}</Pill></td>
                    <td className="py-2 pr-3 tabular-nums">{r.ess === null ? "–" : <><strong className={r.ess >= 11 ? "text-warn" : ""}>{r.ess}</strong>{r.ess_date && <span className="text-muted"> ({czDate(r.ess_date)})</span>}</>}</td>
                    <td className="py-2 pr-3 tabular-nums">{r.adherence_pct === null ? <span className="text-muted">údaj chybí</span> : `${fmt(r.adherence_pct)} % nocí ≥ 4 h`}</td>
                    <td className="py-2 tabular-nums">{r.ahi === null ? <span className="text-muted">údaj chybí</span> : `${fmt(r.ahi)} /h`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-[0.8rem] text-muted">Adherence a AHI za 30 nocí před vyplněním. Prahy: ESS ≥ 11 nadměrná spavost, změna o 3 a více bodů, adherence pod 70 %.</p>
      </div>
    </Card>
  );
}
