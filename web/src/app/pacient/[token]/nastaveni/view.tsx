"use client";

// Upozornění e-mailem (docs/28 §F3): adresa + souhlas → ověřovací e-mail; do ověření nic nechodí. Každý e-mail má odhlášení.
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Brand } from "@/components/logo";
import { useForceLight } from "@/components/theme-toggle";

type Cfg = { has_email: boolean; email: string | null; verified: boolean; unsubscribed: boolean; prefs: Record<string, boolean>; events: Record<string, string>; verification?: string };

export function MySettings({ token }: { token: string }) {
  useForceLight();
  const base = `/api/v1/patient-app/${encodeURIComponent(token)}/email`;
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [prefs, setPrefs] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // pole, která pacient už začal vyplňovat, načtení ze serveru nepřepíše (pomalé připojení)
  const touched = useRef(false);
  const apply = (c: Cfg) => {
    setCfg(c); setPrefs(c.prefs);
    if (!touched.current) { setEmail(c.email ?? ""); setConsent(c.has_email && !c.unsubscribed); }
  };
  const load = useCallback(async () => {
    try { const r = await fetch(base, { cache: "no-store" }); if (r.ok) apply(await r.json()); } catch { /* bez připojení */ }
  }, [base]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  async function save() {
    setBusy(true); setMsg(null);
    try {
      const r = await fetch(base, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: email.trim(), consent, prefs }) });
      if (r.ok) {
        const c: Cfg = await r.json(); apply(c);
        setMsg({ ok: true, text: c.verified ? "Uloženo." : "Poslali jsme vám e-mail. Klikněte v něm na odkaz, teprve pak začnou upozornění chodit." });
      } else setMsg({ ok: false, text: r.status === 422 ? "Zkontrolujte e-mail a zaškrtněte souhlas." : "Nepodařilo se uložit." });
    } catch { setMsg({ ok: false, text: "Telefon je bez připojení." }); }
    setBusy(false);
  }
  async function remove() {
    setBusy(true);
    const r = await fetch(base, { method: "DELETE" }).catch(() => null);
    if (r?.ok) { apply(await r.json()); setMsg({ ok: true, text: "E-mail jsme smazali, upozornění už nebudou chodit." }); }
    setBusy(false);
  }
  async function resend() {
    const r = await fetch(`${base}/resend`, { method: "POST" }).catch(() => null);
    setMsg(r?.ok ? { ok: true, text: "Ověřovací e-mail jsme poslali znovu." } : { ok: false, text: "Nepodařilo se poslat." });
  }

  return (
    <div className="min-h-dvh bg-surface">
      <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-4 px-4 pb-6 pt-[max(1.5rem,env(safe-area-inset-top))] text-foreground">
        <header>
          <Link href={`/pacient/${token}`} className="mb-2 flex min-h-11 w-fit items-center text-[17px] font-semibold text-primary">‹ Zpět</Link>
          <Brand sub="Spánková ambulance" />
          <h1 className="mt-4 text-3xl font-bold">Upozornění e-mailem</h1>
          <p className="mt-1 text-[17px] text-muted">Pošleme vám jen krátkou zprávu, že máte něco nového v aplikaci. Žádné výsledky ani diagnózy.</p>
        </header>

        {cfg?.has_email && (
          <p className={`rounded-xl p-3 text-base ${cfg.verified && !cfg.unsubscribed ? "bg-primary-soft text-primary" : "bg-amber-50 text-amber-900"}`} data-testid="email-state">
            {cfg.unsubscribed ? "Upozornění jste odhlásil(a). Uložením je znovu zapnete." : cfg.verified ? "E-mail je ověřený, upozornění chodí." : "Čekáme na potvrzení e-mailu. Podívejte se do schránky."}
            {cfg.has_email && !cfg.verified && <button type="button" onClick={() => void resend()} className="ml-2 font-semibold underline">Poslat znovu</button>}
          </p>
        )}

        <section className="flex flex-col gap-3 rounded-2xl border border-line bg-white shadow-[var(--shadow-card)] p-4">
          <label className="flex flex-col gap-1 text-base font-bold">E-mail
            <input type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => { touched.current = true; setEmail(e.target.value); }} data-testid="email-input"
              className="h-12 rounded-xl border-2 border-line px-3 text-[17px] font-normal" />
          </label>
          <label className="flex items-start gap-3 text-base">
            <input type="checkbox" checked={consent} onChange={(e) => { touched.current = true; setConsent(e.target.checked); }} className="mt-1 size-6" data-testid="email-consent" />
            Souhlasím se zasíláním upozornění ze spánkové ambulance na tento e-mail. Souhlas mohu kdykoli odvolat.
          </label>
          <fieldset className="flex flex-col gap-1">
            <legend className="mb-1 text-base font-bold">Posílat, když</legend>
            {cfg && Object.entries(cfg.events).map(([k, label]) => (
              <label key={k} className="flex min-h-11 items-center gap-3 text-base">
                <input type="checkbox" checked={!!prefs[k]} onChange={(e) => setPrefs((p) => ({ ...p, [k]: e.target.checked }))} className="size-5" />{label}
              </label>
            ))}
          </fieldset>
          <button type="button" disabled={busy || !email.trim() || !consent} onClick={() => void save()} data-testid="email-save"
            className="h-12 rounded-xl bg-primary text-[17px] font-semibold text-white disabled:opacity-50">Uložit</button>
          {cfg?.has_email && <button type="button" disabled={busy} onClick={() => void remove()} className="h-11 text-base font-semibold text-red-800">Smazat e-mail a vypnout upozornění</button>}
          {msg && <p role="status" className={`text-base font-semibold ${msg.ok ? "text-primary" : "text-red-800"}`}>{msg.text}</p>}
        </section>
      </main>
    </div>
  );
}
