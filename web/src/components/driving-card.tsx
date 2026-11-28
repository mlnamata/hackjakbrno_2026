"use client";

// Řízení vozidla pacienta (pravidlo driving_risk, docs/05 §4.4): žádné / skupina B / profesionální řidič.
// Upozornění je jen NÁVRH pro lékaře, nikdy automatický závěr o způsobilosti.
import { useEffect, useState } from "react";
import { Button, Card, ErrorBox } from "@/components/ui";
import { api } from "@/lib/api";

const OPTIONS: [string, string][] = [["unknown", "Neznámé"], ["none", "Neřídí"], ["b", "Řídí (skupina B)"], ["professional", "Profesionální řidič"]];

export function DrivingCard({ patientId }: { patientId: string }) {
  const [status, setStatus] = useState<string | null>(null);
  const [saved, setSaved] = useState<string>("unknown");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ status: string }>(`/patients/${patientId}/driving`).then((r) => { setStatus(r.status); setSaved(r.status); }).catch(() => setStatus(null));
  }, [patientId]);

  async function save() {
    if (status === null) return;
    setBusy(true); setError(null);
    try {
      const r = await api<{ status: string }>(`/patients/${patientId}/driving`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ status }) });
      setSaved(r.status);
    } catch { setError("Uložení se nepodařilo."); }
    setBusy(false);
  }

  if (status === null) return null;
  return (
    <Card title="Řízení vozidla">
      <ErrorBox error={error} />
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm font-medium">Pacient
          <select value={status} onChange={(e) => setStatus(e.target.value)} className="min-h-11 rounded-lg border border-line bg-white px-3 text-base font-normal">
            {OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <Button variant="secondary" disabled={busy || status === saved} onClick={save}>Uložit</Button>
      </div>
      <p className="mt-3 text-sm text-muted">U řidiče s těžkou OSA a nedostatečnou léčbou (nepoužívá přístroj, adherence pod 70 %, ESS 11 a více) se ve worklistu objeví varování „Riziko při řízení“. Je to návrh k posouzení lékařem, ne závěr o způsobilosti.</p>
    </Card>
  );
}
