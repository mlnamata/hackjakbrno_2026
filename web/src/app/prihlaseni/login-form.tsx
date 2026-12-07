"use client";

// Přihlášení: nahoře přepínač účelu Spánek / Cukr (Cukr = náhled modulu diabetologie, lib/purpose.ts), pod ním
// rychlý vstup bez hesla (Lékař, Sestra, Pacient) pro předvedení a jméno s heslem (správce, účty od správce).
// Po přihlášení vede volba účelu na jeho úvodní stránku (Spánek „/“, Cukr „/diabetes“).
// Rychlý vstup jde vypnout DEMO_MODE=0 (ostrý provoz s reálnými daty).
// - Pacient nemá účet personálu: tlačítko otevře aplikaci pacienta s ukázkovým pacientem (odkaz demo-S001).
// - Tablet se nastavuje v menu profilu (Toto zařízení je tablet). Když už zařízení tabletem je, přihlášení
//   ho vrátí rovnou do čekání na dotazník.
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Stethoscope, UserRound, Syringe } from "lucide-react";
import { TABLET_KEY } from "@/lib/device";
import { PURPOSES, SHOW_PURPOSE_SWITCH, purposeFromPath, rememberPurpose, type Purpose } from "@/lib/purpose";
import { PurposeSwitch } from "@/components/diabetes-ui";

const USER_KEY = "sf-login-user";
const DEMO_PATIENT = "/pacient/demo-S001";
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* bez úložiště */ } };

const QUICK = [
  { username: "lekar", label: "Lékař", hint: "plný přístup ke klinice", icon: Stethoscope },
  { username: "sestra", label: "Sestra", hint: "práce sestry, bez uzavírání zpráv", icon: Syringe },
] as const;

const safeNext = (n: string | null) => (n && n.startsWith("/") && !n.startsWith("//") ? n : null);

export function LoginForm({ initialPurpose = "sleep" }: { initialPurpose?: Purpose }) {
  const router = useRouter();
  const params = useSearchParams();
  // přišel z konkrétní stránky (vypršelé přihlášení) → účet té stránky, jinak poslední volba na zařízení
  const [purpose, setPurposeState] = useState<Purpose>(() => {
    const n = safeNext(params.get("next"));
    if (!SHOW_PURPOSE_SWITCH) return "sleep"; // přepínač schovaný: vždy Spánek
    return n && n !== "/" ? purposeFromPath(n) : initialPurpose;
  });
  const setPurpose = (p: Purpose) => { setPurposeState(p); rememberPurpose(p); };
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [remember, setRemember] = useState(true);

  useEffect(() => {
    // zařízení už je tablet → rovnou do režimu tablet (zrušit jde na tabletu „Pro personál“)
    if (read(TABLET_KEY) && params.get("tablet") !== "0") { router.replace("/tablet"); return; }
    const u = read(USER_KEY);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage je jen v prohlížeči
    if (u) setUsername(u);
  }, [router, params]);

  function goNext() {
    const next = safeNext(params.get("next"));
    rememberPurpose(purpose);
    router.push(next && purposeFromPath(next) === purpose ? next : PURPOSES[purpose].home);
  }

  async function quick(user: string) {
    setBusy(user); setError(null);
    try {
      const r = await fetch("/api/auth/quick", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: user }) });
      if (r.ok) { goNext(); return; }
      setError(r.status === 404 ? "Rychlý vstup je vypnutý, přihlaste se jménem a heslem." : "Přihlášení se nepodařilo, zkuste to znovu.");
    } catch {
      setError("Server neodpovídá.");
    }
    setBusy(null);
  }

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setBusy("form"); setError(null);
    try {
      const r = await fetch("/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username, password, remember }) });
      if (r.ok) { write(USER_KEY, username.trim()); goNext(); return; }
      setError(r.status === 401 ? "Nesprávné jméno nebo heslo." : "Přihlášení se nepodařilo, zkuste to znovu.");
    } catch {
      setError("Server neodpovídá.");
    }
    setBusy(null);
  }

  const tile = "flex min-h-16 w-full items-center gap-3 rounded-md border border-line bg-white px-4 text-left hover:border-primary hover:bg-primary-soft disabled:opacity-60";
  return (
    <div className="mt-4 flex flex-col gap-3">
      {SHOW_PURPOSE_SWITCH && <PurposeSwitch value={purpose} onChange={setPurpose} />}
      <p className="text-muted" data-testid="purpose-intro">{PURPOSES[purpose].intro}</p>
      <p className="mt-2 text-sm font-semibold">Vstoupit jako</p>
      <div className="flex flex-col gap-2" data-testid="quick-login">
        {QUICK.map((q) => (
          <button key={q.username} type="button" disabled={busy !== null} onClick={() => void quick(q.username)} className={tile} data-testid={`quick-${q.username}`}>
            <q.icon className="size-6 shrink-0 text-primary" aria-hidden="true" />
            <span className="min-w-0"><span className="block text-[16px] font-semibold">{busy === q.username ? "Přihlašuji…" : q.label}</span>
              <span className="block text-sm text-muted">{q.hint}</span></span>
          </button>
        ))}
        {purpose === "sleep" && ( // aplikace pacienta zatím jen pro spánek
          <button type="button" disabled={busy !== null} onClick={() => router.push(DEMO_PATIENT)} className={tile} data-testid="quick-pacient">
            <UserRound className="size-6 shrink-0 text-primary" aria-hidden="true" />
            <span className="min-w-0"><span className="block text-[16px] font-semibold">Pacient</span>
              <span className="block text-sm text-muted">aplikace pacienta (ukázkový pacient S001)</span></span>
          </button>
        )}
      </div>
      <p className="text-sm text-muted">Bez hesla, na syntetických datech.</p>

      <div className="mt-2 flex items-center gap-3 text-sm text-muted" aria-hidden="true"><span className="h-px flex-1 bg-line" />nebo jménem a heslem<span className="h-px flex-1 bg-line" /></div>
      <form onSubmit={login} className="flex flex-col gap-3">
        <label htmlFor="user" className="text-sm font-semibold">Přihlašovací jméno</label>
        <input
          id="user" autoComplete="username" autoCapitalize="none" spellCheck={false} value={username} onChange={(e) => setUsername(e.target.value)}
          placeholder="např. horakova nebo admin"
          className="h-12 rounded-md border border-line px-4 text-[16px]"
        />
        <label htmlFor="pw" className="mt-1 text-sm font-semibold">Heslo</label>
        <input
          id="pw" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)}
          aria-describedby={error ? "pw-err" : undefined} aria-invalid={error ? true : undefined}
          className="h-12 rounded-md border border-line px-4 text-[16px]"
        />
        <label className="flex min-h-11 items-center gap-3 text-[15px]">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="size-5" data-testid="login-remember" />
          Zapamatovat na tomto zařízení (30 dní)
        </label>
        <button type="submit" disabled={busy !== null || !username.trim() || !password} className="h-12 rounded-md bg-primary text-[15px] font-semibold text-white hover:brightness-110 disabled:opacity-60">
          {busy === "form" ? "Přihlašuji…" : "Přihlásit"}
        </button>
      </form>
      {error && <p id="pw-err" role="alert" className="text-sm font-medium text-red-800">{error}</p>}
    </div>
  );
}
