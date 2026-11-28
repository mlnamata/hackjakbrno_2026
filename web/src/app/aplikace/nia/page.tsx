"use client";

// SIMULACE přihlášení přes Identitu občana (NIA). Skutečná NIA by pacienta přesměrovala na identitaobcana.cz
// a vrátila ověřenou identitu; tady ji nahrazuje zadané rodné číslo (jen syntetická data, docs/04 §5.2).
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForceLight } from "@/components/theme-toggle";
import { rememberAppToken } from "@/lib/patient-app";

const MEANS = [["mobilni-klic", "Mobilní klíč eGovernmentu"], ["bankid", "Bankovní identita"], ["eobcanka", "eObčanka"]] as const;
const ERR: Record<number, string> = { 404: "Tato identita není pacientem spánkového centra.", 422: "Rodné číslo nemá platný tvar.", 503: "Přihlášení přes Identitu občana teď není dostupné." };

export default function NiaSim() {
  useForceLight();
  const router = useRouter();
  const [means, setMeans] = useState<(typeof MEANS)[number][0] | null>(null);
  const [rc, setRc] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function go(e: React.FormEvent) {
    e.preventDefault();
    if (!means) return;
    setBusy(true); setErr(null);
    try {
      const r = await fetch("/api/v1/patient-app/nia/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ means, rc }) });
      if (r.ok) { const b = await r.json(); rememberAppToken(b.token); router.replace(b.url); return; }
      setErr(ERR[r.status] ?? "Přihlášení se nepodařilo, zkuste to znovu.");
    } catch { setErr("Telefon je bez připojení."); }
    setBusy(false);
  }

  return (
    <div className="min-h-dvh bg-[#f2f4f7]">
      <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-4 px-4 pb-6 pt-[max(1.5rem,env(safe-area-inset-top))] text-[#1b1f24]">
        <p className="rounded-lg border border-dashed border-amber-400 bg-amber-50 px-3 py-2 text-[14px] text-amber-900">Simulace přihlášení přes Identitu občana pro ukázku. Skutečné ověření zatím neprobíhá.</p>
        <header className="flex items-center gap-3">
          <span aria-hidden="true" className="flex size-11 items-center justify-center rounded-md bg-[#2362a2] text-lg font-bold text-white">IO</span>
          <div><h1 className="text-[20px] font-bold leading-tight">Identita občana</h1><p className="text-[14px] text-[#555]">Přihlášení do služby SomnoFlow (spánková ambulance)</p></div>
        </header>
        <form onSubmit={go} className="flex flex-col gap-3 rounded-xl bg-white p-4 shadow-sm">
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-[17px] font-semibold">Vyberte způsob přihlášení</legend>
            {MEANS.map(([v, l]) => (
              <button key={v} type="button" aria-pressed={means === v} onClick={() => setMeans(v)}
                className={`min-h-14 rounded-lg border-2 px-4 text-left text-[17px] ${means === v ? "border-[#2362a2] bg-[#e8f0f9] font-semibold" : "border-[#d6dbe1]"}`}>{l}</button>
            ))}
          </fieldset>
          {means && (
            <>
              <label className="flex flex-col gap-1 text-[16px] font-semibold">Rodné číslo (simulace ověření identity)
                <input value={rc} onChange={(e) => setRc(e.target.value)} inputMode="numeric" autoComplete="off" placeholder="např. 545301/4170" data-testid="nia-rc"
                  className="h-14 rounded-lg border-2 border-[#d6dbe1] px-3 text-[18px] font-normal" />
              </label>
              <button type="submit" disabled={busy || rc.replace(/\D/g, "").length < 9} className="min-h-14 rounded-lg bg-[#2362a2] text-[17px] font-semibold text-white disabled:opacity-40">
                {busy ? "Ověřuji…" : "Přihlásit"}
              </button>
            </>
          )}
          {err && <p role="alert" className="text-[16px] font-medium text-red-700">{err}</p>}
        </form>
        <Link href="/aplikace" className="text-center text-[16px] font-semibold text-[#2362a2]">Zpět</Link>
      </main>
    </div>
  );
}
