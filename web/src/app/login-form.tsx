"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const r = await fetch("/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password }) });
      if (r.ok) {
        const next = params.get("next");
        router.push(next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard");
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
      <label htmlFor="pw" className="text-sm font-semibold">Heslo personálu</label>
      <input
        id="pw" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus
        aria-describedby={error ? "pw-err" : undefined} aria-invalid={error ? true : undefined}
        className="h-12 rounded-xl border border-[#D3E0E1] px-4 text-[16px]"
      />
      {error && <p id="pw-err" role="alert" className="text-sm font-medium text-[#9B1C12]">{error}</p>}
      <button type="submit" disabled={busy} className="h-12 rounded-xl bg-[#0E7C86] text-[15px] font-semibold text-white hover:bg-[#0A5B63] disabled:opacity-60">
        {busy ? "Přihlašuji…" : "Přihlásit"}
      </button>
    </form>
  );
}
