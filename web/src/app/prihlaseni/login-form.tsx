"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [role, setRole] = useState<"doctor" | "nurse">("doctor");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [demo, setDemo] = useState(false);

  useEffect(() => {
    fetch("/api/auth/demo", { cache: "no-store" }).then((r) => r.json()).then((j) => setDemo(Boolean(j.enabled))).catch(() => setDemo(false));
  }, []);

  async function enterDemo() {
    setBusy(true); setError(null);
    try {
      const r = await fetch("/api/auth/demo", { method: "POST" });
      if (r.ok) { router.push("/"); return; }
    } catch { /* chyba níže */ }
    setError("Demo vstup se nepodařil."); setBusy(false);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const r = await fetch("/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ role, password }) });
      if (r.ok) {
        const next = params.get("next");
        router.push(next && next.startsWith("/") && !next.startsWith("//") ? next : "/");
        return;
      }
      setError(r.status === 401 ? "Nesprávné heslo." : "Přihlášení se nepodařilo, zkuste to znovu.");
    } catch {
      setError("Server neodpovídá.");
    }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="mt-6 flex flex-col gap-3">
      <fieldset className="grid grid-cols-2 gap-2">
        <legend className="mb-1 text-sm font-semibold">Přihlásit jako</legend>
        {([["doctor", "Lékař"], ["nurse", "Sestra"]] as const).map(([v, l]) => (
          <button key={v} type="button" aria-pressed={role === v} onClick={() => setRole(v)}
            className={`min-h-12 rounded-lg border text-[15px] font-semibold ${role === v ? "border-primary bg-primary text-white" : "border-line bg-white text-primary hover:bg-primary-soft"}`}>{l}</button>
        ))}
      </fieldset>
      <label htmlFor="pw" className="mt-1 text-sm font-semibold">Heslo</label>
      <input
        id="pw" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus
        aria-describedby={error ? "pw-err" : undefined} aria-invalid={error ? true : undefined}
        className="h-12 rounded-lg border border-line px-4 text-[16px]"
      />
      {error && <p id="pw-err" role="alert" className="text-sm font-medium text-red-800">{error}</p>}
      <button type="submit" disabled={busy} className="h-12 rounded-lg bg-primary text-[15px] font-semibold text-white hover:opacity-85 disabled:opacity-60">
        {busy ? "Přihlašuji…" : "Přihlásit"}
      </button>
      {demo && (
        <div className="mt-2 border-t border-line pt-4">
          <p className="mb-2 text-sm text-muted">Hodnotíte projekt? Vyzkoušejte ho bez hesla na syntetických datech.</p>
          <button type="button" onClick={enterDemo} disabled={busy} className="min-h-12 w-full rounded-lg border-2 border-primary bg-white text-[15px] font-semibold text-primary hover:bg-primary-soft disabled:opacity-60">
            Vstoupit jako porota (demo)
          </button>
        </div>
      )}
    </form>
  );
}
