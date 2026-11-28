"use client";

// Tablet ESS (issue #33): po jedné otázce, velké dotykové plochy (≥ 64 px), antropometrie, výsledek.
// Token z QR kódu (kiosk) nebo „demo“. Bez sítě se odpovědi uloží na tabletu a odešlou, jakmile je spojení.
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ESS_ANSWERS, ESS_ITEMS, bmi, essInterpretation, essTotal, type EssAnswers } from "@/lib/ess";

type Phase = "loading" | "intro" | "ess" | "body" | "review" | "done" | "locked" | "error";
type Payload = { answers: Partial<EssAnswers>; height_cm: number | null; weight_kg: number | null; neck_cm: number | null; weight_method: "reported" };
type Result = { ess_total: number; label: string; bmi: number | null; queued?: boolean };

const queueKey = (t: string) => `sf-queue-${t}`;
const safe = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* bez úložiště */ } },
  del: (k: string) => { try { localStorage.removeItem(k); } catch { /* bez úložiště */ } },
};

async function post(token: string, payload: Payload): Promise<Result> {
  const res = await fetch(`/api/v1/kiosk/sessions/${encodeURIComponent(token)}/submit`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload),
  });
  const body = await res.json().catch(() => ({}));
  if (res.status === 410) throw Object.assign(new Error("used"), { fatal: true });
  if (!res.ok) throw new Error(String(res.status));
  return { ess_total: body.ess_total, label: body.interpretation?.label ?? "", bmi: body.bmi ?? null };
}

/** Odemknutí sestrou: znovu zadané heslo přihlášeného uživatele (viz /api/auth/verify). */
function Unlock({ onClose, onOk }: { onClose: () => void; onOk: () => void }) {
  const [pw, setPw] = useState("");
  const [err, setErr] = useState(false);
  const [busy, setBusy] = useState(false);
  async function go(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(false);
    try {
      const r = await fetch("/api/auth/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: pw }) });
      if (r.ok) { onOk(); return; }
    } catch { /* chyba níže */ }
    setErr(true); setBusy(false);
  }
  return (
    <div role="dialog" aria-modal="true" aria-label="Odemknutí sestrou" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-5">
      <form onSubmit={go} className="w-full max-w-md rounded-3xl bg-white p-7 shadow-xl">
        <h2 className="text-2xl font-bold">Pouze pro personál</h2>
        <p className="mt-1 text-lg text-[#4B6468]">Zadejte své heslo a vrátíte se do aplikace.</p>
        <input type="password" autoFocus autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} aria-label="Heslo"
          className="mt-4 h-16 w-full rounded-2xl border-2 border-line px-5 text-2xl" />
        {err && <p role="alert" className="mt-2 text-lg font-medium text-[#9B1C12]">Heslo nesouhlasí.</p>}
        <div className="mt-5 flex gap-3">
          <button type="button" onClick={onClose} className="min-h-14 flex-1 rounded-2xl border-2 border-primary text-lg font-semibold text-primary">Zpět</button>
          <button type="submit" disabled={busy || !pw} className="min-h-14 flex-1 rounded-2xl bg-primary text-lg font-semibold text-white disabled:opacity-40">Odemknout</button>
        </div>
      </form>
    </div>
  );
}

export function Tablet({ token }: { token: string }) {
  const router = useRouter();
  const handover = useSearchParams().get("predani") === "1"; // sestra předala tablet pacientovi (zamčený režim)
  const [unlocking, setUnlocking] = useState(false);
  const [phase, setPhase] = useState<Phase>("loading");
  const [who, setWho] = useState<string>("");
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Partial<EssAnswers>>({});
  const [height, setHeight] = useState("");
  const [weight, setWeight] = useState("");
  const [neck, setNeck] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // ověření tokenu; offline pokračujeme s lokálními otázkami
  useEffect(() => {
    let alive = true;
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    fetch(`/api/v1/kiosk/sessions/${encodeURIComponent(token)}`, { cache: "no-store" })
      .then(async (r) => {
        if (!alive) return;
        if (r.status === 410 || r.status === 404) {
          setError(r.status === 410 ? "Tento odkaz už byl použit nebo vypršel. Požádejte sestru o nový QR kód." : "Odkaz není platný. Požádejte sestru o nový QR kód.");
          setPhase("error"); return;
        }
        if (r.ok) setWho((await r.json()).patient_display ?? "");
        setPhase("intro");
      })
      .catch(() => alive && setPhase("intro"));
    return () => { alive = false; };
  }, [token]);

  // režim předání: tlačítko Zpět v prohlížeči pacienta nikam nevede
  useEffect(() => {
    if (!handover) return;
    history.pushState(null, "", location.href);
    // zachytí popstate dřív než router Next.js, takže tlačítko Zpět pacienta nevyvede z dotazníku
    const lock = (e: PopStateEvent) => { e.stopImmediatePropagation(); history.pushState(null, "", location.href); };
    window.addEventListener("popstate", lock, { capture: true });
    return () => window.removeEventListener("popstate", lock, { capture: true });
  }, [handover]);

  // po vyplnění se výsledek po chvíli skryje a tablet čeká na sestru (soukromí dalšího pacienta)
  useEffect(() => {
    if (phase !== "done" || !handover) return;
    const t = setTimeout(() => setPhase("locked"), 12000);
    return () => clearTimeout(t);
  }, [phase, handover]);

  // odeslání dříve uložených odpovědí po obnovení spojení
  useEffect(() => {
    const flush = async () => {
      const raw = safe.get(queueKey(token));
      if (!raw) return;
      try { await post(token, JSON.parse(raw)); safe.del(queueKey(token)); } catch { /* zkusíme znovu */ }
    };
    window.addEventListener("online", flush);
    return () => window.removeEventListener("online", flush);
  }, [token]);

  const total = essTotal(answers);
  const bmiValue = bmi(Number(height.replace(",", ".")), Number(weight.replace(",", ".")));
  const num = (s: string) => (s.trim() ? Number(s.replace(",", ".")) : null);
  const bodyOk = useMemo(() => {
    const h = num(height), w = num(weight), n = num(neck);
    return (h === null || (h >= 50 && h <= 250)) && (w === null || (w >= 20 && w <= 350)) && (n === null || (n >= 20 && n <= 80));
  }, [height, weight, neck]);

  const pick = useCallback((id: keyof EssAnswers, v: 0 | 1 | 2 | 3) => {
    setAnswers((a) => ({ ...a, [id]: v }));
    setTimeout(() => setStep((s) => (s < ESS_ITEMS.length - 1 ? s + 1 : s)), 180);
    if (step === ESS_ITEMS.length - 1) setTimeout(() => setPhase("body"), 260);
  }, [step]);

  async function submit() {
    if (total === null) return;
    setBusy(true);
    const payload: Payload = { answers, height_cm: num(height), weight_kg: num(weight), neck_cm: num(neck), weight_method: "reported" };
    try {
      setResult(await post(token, payload));
    } catch (e) {
      if ((e as { fatal?: boolean }).fatal) { setError("Odkaz už byl použit. Požádejte sestru o nový QR kód."); setPhase("error"); setBusy(false); return; }
      safe.set(queueKey(token), JSON.stringify(payload)); // offline fronta
      setResult({ ess_total: total, label: essInterpretation(total).label, bmi: bmiValue, queued: true });
    }
    setPhase("done"); setBusy(false);
  }

  const shell = "mx-auto flex min-h-screen max-w-3xl flex-col px-5 py-6 text-foreground";
  const staffBar = handover && phase !== "loading" ? (
    <div className="fixed right-3 top-3 z-40">
      <button type="button" onClick={() => setUnlocking(true)} className="min-h-12 rounded-xl border border-line bg-white/90 px-4 text-base font-medium text-muted">Pro personál</button>
    </div>
  ) : null;
  const unlockDialog = unlocking ? <Unlock onClose={() => setUnlocking(false)} onOk={() => router.push("/kiosk?hotovo=1")} /> : null;
  const big = "min-h-16 rounded-2xl px-8 text-xl font-semibold disabled:opacity-40";
  const primary = `${big} bg-primary text-white active:bg-[#16304f]`;
  const secondary = `${big} border-2 border-primary bg-white text-primary`;

  if (phase === "locked") return (
    <main className={shell}>
      {staffBar}{unlockDialog}
      <div className="m-auto flex max-w-xl flex-col gap-4 text-center" role="status">
        <p className="text-6xl" aria-hidden="true">✓</p>
        <h1 className="text-4xl font-bold">Děkujeme, máte hotovo</h1>
        <p className="text-2xl text-[#2F4A4E]">Vraťte prosím tablet sestře.</p>
      </div>
    </main>
  );
  if (phase === "loading") return <main className={shell}><p className="m-auto text-xl text-muted">Načítám…</p></main>;
  if (phase === "error") return <main className={shell}><p role="alert" className="m-auto max-w-md text-center text-2xl font-semibold">{error}</p></main>;

  if (phase === "intro") return (
    <main className={shell}>
      {staffBar}{unlockDialog}
      <div className="m-auto flex max-w-xl flex-col gap-6 text-center">
        <p className="text-lg font-semibold uppercase tracking-wide text-primary">Spánkové centrum</p>
        <h1 className="text-4xl font-bold leading-tight">Dotazník spavosti</h1>
        <p className="text-xl leading-relaxed text-[#2F4A4E]">Dřímáte nebo usínáte v situacích, které budou následovat? Nejedná se o únavu. Otázky se týkají Vašeho běžného života v poslední době. Zabere to asi minutu.</p>
        {who && <p className="text-lg text-muted">Pacient: {who}</p>}
        <button type="button" className={primary} onClick={() => setPhase("ess")}>Začít</button>
      </div>
    </main>
  );

  if (phase === "ess") {
    const item = ESS_ITEMS[step];
    return (
      <main className={shell}>
      {staffBar}{unlockDialog}
        <div className="mb-6" aria-label={`Otázka ${step + 1} z ${ESS_ITEMS.length}`}>
          <div className="flex justify-between text-lg font-semibold"><span>Otázka {step + 1} z {ESS_ITEMS.length}</span></div>
          <div className="mt-2 h-3 overflow-hidden rounded-full bg-[#DCE7E8]"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${((step + 1) / ESS_ITEMS.length) * 100}%` }} /></div>
        </div>
        <fieldset className="flex flex-1 flex-col gap-5">
          <legend className="mb-2 text-3xl font-bold leading-snug">{item.text}</legend>
          <p className="-mt-2 text-lg text-muted">Jak je pravděpodobné, že byste dřímal/a nebo usnul/a?</p>
          <div className="flex flex-col gap-3">
            {ESS_ANSWERS.map((a) => {
              const selected = answers[item.linkId] === a.value;
              return (
                <button key={a.value} type="button" aria-pressed={selected} onClick={() => pick(item.linkId, a.value)}
                  className={`flex min-h-20 items-center gap-5 rounded-2xl border-2 px-6 text-left text-xl ${selected ? "border-primary bg-primary text-white" : "border-line bg-white active:bg-primary-soft"}`}>
                  <span className="text-3xl font-bold">{a.value}</span><span>{a.label}</span>
                </button>
              );
            })}
          </div>
        </fieldset>
        <div className="mt-6 flex justify-between">
          <button type="button" className={secondary} disabled={step === 0} onClick={() => setStep((s) => s - 1)}>← Zpět</button>
          {answers[item.linkId] !== undefined && step === ESS_ITEMS.length - 1 && <button type="button" className={primary} onClick={() => setPhase("body")}>Dál →</button>}
        </div>
      </main>
    );
  }

  if (phase === "body") return (
    <main className={shell}>
      {staffBar}{unlockDialog}
      <h1 className="text-3xl font-bold">Výška a váha</h1>
      <p className="mt-2 text-lg text-muted">Můžete přeskočit, sestra to změří. Hodnoty stačí přibližné.</p>
      <div className="mt-6 flex flex-col gap-5">
        {[["Výška (cm)", height, setHeight, "numeric", "h"], ["Váha (kg)", weight, setWeight, "decimal", "w"], ["Obvod krku (cm), volitelné", neck, setNeck, "decimal", "n"]].map(([label, val, set, mode, id]) => (
          <label key={id as string} className="flex flex-col gap-2 text-xl font-semibold">
            {label as string}
            <input inputMode={mode as "numeric" | "decimal"} value={val as string} onChange={(e) => (set as (v: string) => void)(e.target.value)}
              className="h-16 rounded-2xl border-2 border-line px-5 text-2xl font-normal" />
          </label>
        ))}
        {!bodyOk && <p role="alert" className="text-lg font-medium text-[#9B1C12]">Zkontrolujte prosím zadané hodnoty.</p>}
        {bmiValue !== null && bodyOk && <p className="text-xl">BMI: <strong>{bmiValue}</strong></p>}
      </div>
      <div className="mt-auto flex justify-between pt-8">
        <button type="button" className={secondary} onClick={() => { setStep(ESS_ITEMS.length - 1); setPhase("ess"); }}>← Zpět</button>
        <button type="button" className={primary} disabled={!bodyOk} onClick={() => setPhase("review")}>Dál →</button>
      </div>
    </main>
  );

  if (phase === "review") return (
    <main className={shell}>
      {staffBar}{unlockDialog}
      <h1 className="text-3xl font-bold">Zkontrolujte odpovědi</h1>
      <ul className="mt-5 flex flex-col divide-y divide-line rounded-2xl border border-line bg-white">
        {ESS_ITEMS.map((it, i) => (
          <li key={it.linkId}>
            <button type="button" onClick={() => { setStep(i); setPhase("ess"); }} className="flex min-h-14 w-full items-center justify-between gap-4 px-5 py-3 text-left text-lg">
              <span>{i + 1}. {it.text}</span><span className="text-2xl font-bold">{answers[it.linkId] ?? "–"}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-lg text-muted">Dotkněte se řádku, pokud chcete odpověď změnit.</p>
      <div className="mt-auto flex justify-between pt-8">
        <button type="button" className={secondary} onClick={() => setPhase("body")}>← Zpět</button>
        <button type="button" className={primary} disabled={total === null || busy} onClick={submit}>{busy ? "Odesílám…" : "Odeslat"}</button>
      </div>
    </main>
  );

  return (
    <main className={shell}>
      {staffBar}{unlockDialog}
      <div className="m-auto flex max-w-xl flex-col gap-5 text-center" role="status">
        <p className="text-6xl" aria-hidden="true">✓</p>
        <h1 className="text-4xl font-bold">Děkujeme</h1>
        {result && <>
          <p className="text-2xl">Skóre spavosti <strong>{result.ess_total}</strong> z 24</p>
          {result.label && <p className="text-xl text-[#2F4A4E]">{result.label}</p>}
          {result.bmi !== null && <p className="text-xl text-[#2F4A4E]">BMI {result.bmi}</p>}
          <p className="text-lg text-muted">Výsledek s vámi probere lékař.</p>
          {result.queued && <p className="rounded-xl bg-[#FFF3DC] px-4 py-3 text-lg text-[#6B3F00]">Spojení se serverem chybí. Odpovědi jsou uložené v tabletu a odešlou se po obnovení spojení.</p>}
        </>}
      </div>
    </main>
  );
}
