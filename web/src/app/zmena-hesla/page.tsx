"use client";

// Změna hesla (#71). Účet, který založil správce nebo mu heslo resetoval, sem proxy pošle hned po přihlášení
// a jinam ho nepustí, dokud si dočasné heslo nezmění. Sem lze přijít i dobrovolně z menu profilu.
import { useState } from "react";
import { Brand } from "@/components/logo";

const field = "h-12 rounded-md border border-line px-4 text-[16px]";

export default function ChangePasswordPage() {
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mismatch = again.length > 0 && next !== again;
  const valid = cur && next.length >= 8 && next === again;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    const r = await fetch("/api/auth/password", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ current_password: cur, new_password: next }) }).catch(() => null);
    const b = r ? await r.json().catch(() => ({})) : {};
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- záměrně plné načtení
    if (r?.ok) { window.location.assign("/"); return; } // plná navigace: proxy znovu ověří stav účtu (klientský router se zasekl na staré relaci)
    setError(b.detail ?? "Heslo se nepodařilo změnit.");
    setBusy(false);
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-surface p-5 text-foreground">
      <div className="w-full max-w-md rounded-[var(--radius-card)] border border-line bg-white shadow-[var(--shadow-card)] p-8">
        <Brand />
        <h1 className="mt-6 text-[1.6rem] font-bold">Změna hesla</h1>
        <p className="mt-1 text-muted">Pokud jste dostali dočasné heslo od správce, nastavte si prosím vlastní. Aspoň 8 znaků.</p>
        <form onSubmit={submit} className="mt-6 flex flex-col gap-3" data-testid="password-change">
          <label htmlFor="pw-cur" className="text-sm font-semibold">Současné heslo</label>
          <input id="pw-cur" type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} className={field} required />
          <label htmlFor="pw-new" className="text-sm font-semibold">Nové heslo</label>
          <input id="pw-new" type="password" autoComplete="new-password" minLength={8} value={next} onChange={(e) => setNext(e.target.value)} className={field} required />
          <label htmlFor="pw-again" className="text-sm font-semibold">Nové heslo znovu</label>
          <input id="pw-again" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)}
            aria-invalid={mismatch || undefined} className={`${field} ${mismatch ? "border-red-600" : ""}`} required />
          {mismatch && <p className="text-sm font-medium text-red-700">Hesla se neshodují.</p>}
          {error && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-red-800">{error}</p>}
          <button type="submit" disabled={!valid || busy} className="mt-2 h-12 rounded-md bg-primary text-[15px] font-semibold text-white hover:brightness-110 disabled:opacity-60">
            {busy ? "Ukládám…" : "Změnit heslo"}
          </button>
        </form>
      </div>
    </main>
  );
}
