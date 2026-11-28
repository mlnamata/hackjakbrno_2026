"use client";

// Režim tablet: zařízení se pojmenuje (např. „Ambulance 2“), hlásí se backendu každé 3 s a čeká.
// Jakmile mu personál vybere pacienta (Dotazník → Odeslat na tablet), samo otevře dotazník v zamčeném režimu.
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Brand } from "@/components/logo";
import { Unlock } from "@/components/tablet";
import { useForceLight } from "@/components/theme-toggle";
import { setDevice } from "@/lib/device";

const KEY = "sf-tablet";
const POLL_MS = 3000;
type Stored = { id?: string; name: string };

const read = (): Stored | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? "null"); } catch { return null; } };
const write = (v: Stored | null) => { try { if (v) localStorage.setItem(KEY, JSON.stringify(v)); else localStorage.removeItem(KEY); } catch { /* bez úložiště */ } };

export function TabletMode() {
  useForceLight();
  const router = useRouter();
  const ended = useSearchParams().get("konec") === "1";
  const [tablet, setTablet] = useState<Stored | null>(null);
  const [ready, setReady] = useState(false);
  const [name, setName] = useState("");
  const [online, setOnline] = useState(true);
  const [unlocking, setUnlocking] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const reg = useRef<Stored | null>(null);

  useEffect(() => {
    if (ended) { write(null); setDevice(""); }
    const t = ended ? null : read();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage je jen v prohlížeči
    setTablet(t); setReady(true);
  }, [ended]);

  async function register(n: string, id?: string): Promise<Stored | null> {
    const r = await fetch("/api/v1/kiosk/tablets/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: n, id }) });
    if (!r.ok) return null;
    const b = (await r.json()) as { id: string; name: string };
    const s = { id: b.id, name: b.name };
    write(s); setDevice(b.name);
    return s;
  }

  useEffect(() => {
    if (!tablet) return;
    let alive = true;
    reg.current = tablet;
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    const tick = async () => {
      try {
        let cur = reg.current;
        if (!cur?.id) { cur = await register(tablet.name); reg.current = cur; if (!cur) throw new Error("register"); }
        const r = await fetch(`/api/v1/kiosk/tablets/${encodeURIComponent(cur.id!)}/poll`, { method: "POST", cache: "no-store" });
        if (!alive) return;
        if (r.status === 404) { reg.current = { name: cur.name }; return; } // backend tablet nezná, příště se zaregistruje znovu
        if (!r.ok) throw new Error(String(r.status));
        setOnline(true);
        const b = (await r.json()) as { session: { url: string } | null };
        if (b.session) router.replace(`${b.session.url}?predani=1&tablet=1`);
      } catch {
        if (alive) setOnline(false);
      }
    };
    tick();
    const t = setInterval(tick, POLL_MS);
    return () => { alive = false; clearInterval(t); };
  }, [tablet, router]);

  async function start(e: React.FormEvent) {
    e.preventDefault();
    const n = name.trim();
    if (!n) return;
    setErr(null);
    try {
      const s = await register(n);
      if (!s) throw new Error("register");
      reg.current = s; setTablet(s);
    } catch {
      setErr("Tablet se nepodařilo zaregistrovat. Zkontrolujte spojení a přihlášení.");
    }
  }

  const shell = "mx-auto flex min-h-dvh w-full max-w-3xl flex-col px-5 pb-6 pt-[max(1.5rem,env(safe-area-inset-top))] text-foreground";
  if (!ready) return <main className={shell} />;

  if (!tablet) return (
    <main className={shell}>
      <Brand />
      <form onSubmit={start} className="m-auto flex w-full max-w-md flex-col gap-4" data-testid="tablet-name-form">
        <h1 className="text-3xl font-bold">Režim tablet</h1>
        <p className="text-lg text-muted">{ended ? "Režim tablet je ukončen. " : ""}Pojmenujte tento tablet, například podle ambulance. Personál pak jedním klikem vybere, na kterém tabletu se dotazník otevře.</p>
        <label className="flex flex-col gap-2 text-lg font-medium">Název tabletu
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoFocus placeholder="např. Ambulance 2" data-testid="tablet-name"
            className="h-16 rounded-2xl border-2 border-line bg-white px-5 text-2xl font-normal" />
        </label>
        {err && <p role="alert" className="text-lg font-medium text-red-700">{err}</p>}
        <button type="submit" disabled={!name.trim()} className="min-h-16 rounded-2xl bg-primary px-8 text-xl font-semibold text-white disabled:opacity-40">Spustit režim tablet</button>
      </form>
    </main>
  );

  return (
    <main className={shell} data-testid="tablet-waiting">
      <div className="flex items-start justify-between gap-4">
        <Brand />
        <button type="button" onClick={() => setUnlocking(true)} className="min-h-12 rounded-xl border border-line bg-white/90 px-4 text-base font-medium text-muted">Pro personál</button>
      </div>
      {unlocking && <Unlock onClose={() => setUnlocking(false)} onOk={() => router.replace("/tablet?konec=1")} />}
      <div className="m-auto flex max-w-xl flex-col gap-4 text-center" role="status" aria-live="polite">
        <p className="text-sm font-semibold uppercase tracking-wide text-muted">Tablet</p>
        <h1 className="text-5xl font-bold" data-testid="tablet-title">{tablet.name}</h1>
        <p className="text-2xl text-muted">Čeká na pokyn od personálu. Dotazník se otevře sám.</p>
        <p className={`mx-auto flex items-center gap-2 rounded-full px-4 py-2 text-base font-medium ${online ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>
          <span className={`inline-block size-2.5 rounded-full ${online ? "animate-pulse bg-emerald-600" : "bg-amber-600"}`} />
          {online ? "Připojeno" : "Bez spojení, zkouším znovu…"}
        </p>
      </div>
    </main>
  );
}
