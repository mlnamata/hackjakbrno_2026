"use client";

// Příjem termínu z NIS do kalendáře (#72). V provozu zprávu posílá NIS sám (integrační engine → POST /nis/appointments);
// tady jde vložit ukázkovou nebo vlastní zprávu a vidět, co s ní kalendář udělá (nový termín, přesun, zrušení, kolize).
import Link from "next/link";
import { useState } from "react";
import { Button, Card, ErrorBox } from "@/components/ui";
import { api } from "@/lib/api";

type Result = { status: string; appointment?: { id: string; display: string; start: string; kind_label: string; resource: string };
  warnings: unknown[]; reason?: string };
const STATUS: Record<string, string> = { created: "Nový termín v kalendáři", updated: "Termín v kalendáři změněn",
  cancelled: "Termín v kalendáři zrušen", ignored: "Zpráva nic nezměnila" };

export function NisInboundCard() {
  const [nis, setNis] = useState<"nis-a" | "nis-b">("nis-a");
  const [payload, setPayload] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e));

  async function example() {
    setError(null); setResult(null);
    try { setPayload((await api<{ payload: string }>(`/sim/nis/appointment-example?nis=${nis}`)).payload.replace(/\r/g, "\n")); }
    catch (e) { fail(e); }
  }
  async function receive() {
    setBusy(true); setError(null); setResult(null);
    try { setResult(await api<Result>(`/nis/appointments?nis=${nis}`, { method: "POST", body: payload.replace(/\n/g, nis === "nis-a" ? "\r" : "\n") })); }
    catch (e) { fail(e); }
    setBusy(false);
  }

  return (
    <Card title="Termín z NIS do kalendáře" description="Objednávky, přesuny a zrušení z nemocničního systému se propíšou do kalendáře spánkové ambulance. Změny z kalendáře jdou opačně do schránek výše.">
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Zdrojový NIS" value={nis} onChange={(e) => { setNis(e.target.value as "nis-a" | "nis-b"); setPayload(""); setResult(null); }}
          className="h-11 rounded-md border border-line bg-white px-3 text-[16px]">
          <option value="nis-a">NIS-A (HL7 v2, SIU)</option><option value="nis-b">NIS-B (FHIR Appointment)</option>
        </select>
        <Button variant="secondary" onClick={example}>Vložit ukázkovou zprávu</Button>
      </div>
      <textarea value={payload} onChange={(e) => setPayload(e.target.value)} rows={8} aria-label="Zpráva z NIS" spellCheck={false}
        placeholder="Zpráva SIU^S12 až S15 nebo FHIR Appointment" className="mt-3 w-full rounded-md border border-line p-3 font-mono text-xs" data-testid="nis-inbound" />
      <div className="mt-2"><Button onClick={receive} disabled={busy || !payload.trim()}>{busy ? "Přijímám…" : "Přijmout do kalendáře"}</Button></div>
      <ErrorBox error={error === "patient_unknown" ? "Pacienta s tímto RČ ClinicFlow nezná. Nejdřív ho vyhledejte podle RČ v Pacientech a načtěte do ClinicFlow." : error} />
      {result && (
        <div role="status" className="mt-3 rounded-md border border-line bg-surface p-3">
          <p className="font-semibold">{STATUS[result.status] ?? result.status}{result.reason ? `: ${result.reason}` : ""}</p>
          {result.appointment && (
            <p className="mt-1">{result.appointment.display}, {result.appointment.start.replace("T", " ")}, {result.appointment.kind_label}, {result.appointment.resource}.{" "}
              <Link href="/kalendar" className="font-semibold text-primary underline">Otevřít kalendář</Link></p>
          )}
          {result.warnings.length > 0 && <p className="mt-1 font-semibold text-warn">Termín koliduje nebo je mimo pravidla ambulance. Uložen podle NIS, zkontrolujte ho v kalendáři.</p>}
        </div>
      )}
    </Card>
  );
}
