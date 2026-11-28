"use client";

// Telefon a souhlas pacienta se SMS upozorněním (docs/19). Telefon se ukládá jen se souhlasem, zpět se ukazuje maskovaný.
import { useEffect, useState } from "react";
import { Button, Card, ErrorBox } from "@/components/ui";
import { ApiError, api, czDate } from "@/lib/api";

type Contact = { patient_id: string; has_contact: boolean; phone_masked: string | null; consent_at: string | null };

export function ContactCard({ patientId }: { patientId: string }) {
  const [c, setC] = useState<Contact | null>(null);
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { api<Contact>(`/patients/${patientId}/contact`).then(setC).catch(() => setC(null)); }, [patientId]);

  async function save() {
    setBusy(true); setError(null);
    try {
      setC(await api<Contact>(`/patients/${patientId}/contact`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ phone, consent, consent_by: "personál" }) }));
      setPhone(""); setConsent(false);
    } catch (e) {
      setError(e instanceof ApiError && e.message.includes("invalid_phone") ? "Telefon zadejte v mezinárodním tvaru, např. +420 777 123 456." : "Uložení se nepodařilo.");
    }
    setBusy(false);
  }

  async function revoke() {
    setBusy(true); setError(null);
    try { setC(await api<Contact>(`/patients/${patientId}/contact`, { method: "DELETE" })); } catch { setError("Odvolání se nepodařilo."); }
    setBusy(false);
  }

  if (!c) return null;
  return (
    <Card title="SMS upozornění pacientovi">
      <ErrorBox error={error} />
      {c.has_contact ? (
        <div className="space-y-2">
          <p>Telefon <strong>{c.phone_masked}</strong>, souhlas od {czDate(c.consent_at)}.</p>
          <p className="text-sm text-muted">Při 3 nocích bez užití přístroje pacient dostane SMS, po 5 nocích se to oznámí lékaři.</p>
          <Button variant="secondary" disabled={busy} onClick={revoke}>Odvolat souhlas a smazat telefon</Button>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-muted">Bez souhlasu a telefonu se SMS neposílá (lékař se o nepoužívání dozví i tak).</p>
          <label className="flex flex-col gap-1 text-sm font-medium">Telefon
            <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="+420 777 123 456" className="min-h-11 rounded-lg border border-line px-3 text-base font-normal" />
          </label>
          <label className="flex min-h-11 items-start gap-2 py-1 text-[0.95rem]">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1 size-5" />
            Pacient souhlasí se zasíláním SMS upozornění ze spánkové ambulance.
          </label>
          <Button disabled={busy || !consent || !phone.trim()} onClick={save}>Uložit telefon a souhlas</Button>
        </div>
      )}
    </Card>
  );
}
