"use client";

// Tablet ESS (issue #33): po jedné otázce, velké dotykové plochy (≥ 64 px), antropometrie, výsledek.
// Token z QR kódu (kiosk) nebo „demo“. Bez sítě se odpovědi uloží na tabletu (lib/offline-queue.ts) a odešlou,
// jakmile je spojení. Režim předání (?predani=1): tablet je zamčený na dotazníku, odemkne ho sestra heslem.
import { useRouter, useSearchParams } from "next/navigation";
import { ReadAloud } from "@/components/read-aloud";
import { useEffect, useRef, useState } from "react";
import { ESS_ANSWERS, ESS_ITEMS, bmi, essInterpretation, essTotal, ratio, type EssAnswers } from "@/lib/ess";
import { QUEUE_EVENT, enqueue, flushQueue, pendingCount, sendSubmit } from "@/lib/offline-queue";
import { useForceLight } from "@/components/theme-toggle";
import { Brand } from "@/components/logo";

type Phase = "loading" | "intro" | "ess" | "custom" | "body" | "review" | "done" | "locked" | "error";
// varianta dotazníku (backend routers/questionnaires.py): bloky ESS a tělesné míry + vlastní otázky
type Question = { linkId: string; text: string; type: "yesno" | "choice" | "scale" | "number" | "text"; options: string[]; required: boolean };
type Template = { id: string; name: string; description: string; ess: boolean; body: boolean; questions: Question[] };
type CustomValue = boolean | number | string;
const DEFAULT_TPL: Template = { id: "vstupni", name: "Dotazník spavosti", description: "", ess: true, body: true, questions: [] };
type Driving = "none" | "b" | "professional";
type Payload = { answers: Partial<EssAnswers>; height_cm: number | null; weight_kg: number | null; neck_cm: number | null; weight_method: "reported";
  waist_cm: number | null; hip_cm: number | null; bp_sys: number | null; bp_dia: number | null; heart_rate: number | null;
  phone?: string; sms_consent?: boolean; driving?: Driving; custom?: Record<string, CustomValue> };
const DRIVING: [Driving, string][] = [["none", "Neřídím"], ["b", "Řídím osobní auto"], ["professional", "Řídím profesionálně (řidič z povolání)"]];
type Result = { ess_total: number | null; label: string; bmi: number | null; whr?: number | null; whtr?: number | null; queued?: boolean; unsaved?: boolean };

const OFFLINE_DEMO = process.env.NEXT_PUBLIC_DEMO_OFFLINE === "1";
const LOCK_AFTER_MS = 12_000; // výsledek po vyplnění zmizí (soukromí dalšího pacienta)
const IDLE_RESET_MS = 5 * 60_000; // rozpracovaný dotazník bez dotyku se po 5 min vrátí na úvod (předání)

const cz = (v: number) => v.toLocaleString("cs-CZ", { maximumFractionDigits: 1 });
const cz2 = (v: number) => v.toLocaleString("cs-CZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = (s: string) => (s.trim() ? Number(s.trim().replace(",", ".")) : null);
const inRange = (v: number | null, lo: number, hi: number) => v === null || (Number.isFinite(v) && v >= lo && v <= hi);

/** Odemknutí sestrou: znovu zadané heslo přihlášeného uživatele (viz /api/auth/verify). */
export function Unlock({ onClose, onOk }: { onClose: () => void; onOk: () => void }) {
  const [pw, setPw] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [noPassword, setNoPassword] = useState(false); // přihlášení vypnuté nebo porota: heslo není potřeba
  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" }).then((r) => r.json()).then((m) => setNoPassword(m.role === "demo" || m.auth === "off")).catch(() => {});
  }, []);
  async function go(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    try {
      const r = await fetch("/api/auth/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: pw }) });
      if (r.ok) { onOk(); return; }
      setErr(r.status === 401 || r.status === 403 ? "Heslo nesouhlasí." : "Ověření se nepodařilo, zkuste to znovu.");
    } catch {
      setErr("Tablet je bez spojení, heslo teď nejde ověřit.");
    }
    setBusy(false);
  }
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="unlock-title" className="fixed inset-0 z-50 flex items-center justify-center overscroll-contain bg-black/50 p-5"
      onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <form onSubmit={go} className="w-full max-w-md rounded-3xl bg-white p-7 shadow-xl" data-testid="tablet-unlock">
        <h2 id="unlock-title" className="text-2xl font-bold">Pouze pro personál</h2>
        <p className="mt-1 text-lg text-muted">{noPassword ? "Demo režim: heslo není potřeba, stačí Odemknout." : "Zadejte své heslo a vrátíte se do aplikace."}</p>
        {!noPassword && <input type="password" autoFocus autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} aria-label="Heslo"
          className="mt-4 h-16 w-full rounded-2xl border-2 border-line px-5 text-2xl" />}
        {err && <p role="alert" className="mt-2 text-lg font-medium text-red-700">{err}</p>}
        <div className="mt-5 flex gap-3">
          <button type="button" onClick={onClose} className="min-h-14 flex-1 rounded-2xl border-2 border-primary text-lg font-semibold text-primary">Zpět</button>
          <button type="submit" disabled={busy || (!pw && !noPassword)} className="min-h-14 flex-1 rounded-2xl bg-primary text-lg font-semibold text-white disabled:opacity-40">{busy ? "Ověřuji…" : "Odemknout"}</button>
        </div>
      </form>
    </div>
  );
}

export function Tablet({ token }: { token: string }) {
  useForceLight();
  const router = useRouter();
  const params = useSearchParams();
  const handover = params.get("predani") === "1"; // sestra předala tablet pacientovi (zamčený režim)
  const tabletMode = params.get("tablet") === "1"; // tablet v režimu tablet (/tablet): po dotazníku se sám vrátí do čekání
  const [unlocking, setUnlocking] = useState(false);
  const [phase, setPhase] = useState<Phase>("loading");
  const [who, setWho] = useState<string>("");
  const [step, setStep] = useState(0);
  const [fromReview, setFromReview] = useState(false); // úprava jedné odpovědi z rekapitulace
  const [answers, setAnswers] = useState<Partial<EssAnswers>>({});
  const [tpl, setTpl] = useState<Template>(DEFAULT_TPL);
  const [qStep, setQStep] = useState(0);
  const [cust, setCust] = useState<Record<string, CustomValue>>({}); // číslo a text jako řetězec, převod při odeslání
  const [height, setHeight] = useState("");
  const [weight, setWeight] = useState("");
  const [neck, setNeck] = useState("");
  const [waist, setWaist] = useState("");
  const [hip, setHip] = useState("");
  const [sys, setSys] = useState("");
  const [dia, setDia] = useState("");
  const [pulse, setPulse] = useState("");
  // co v systému chybí (backend missing_data): dotazník se na to zeptá a doplní to do záznamu
  const [missing, setMissing] = useState<string[]>([]);
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [driving, setDriving] = useState<Driving | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [online, setOnline] = useState(true);
  const [queued, setQueued] = useState(0);
  const advance = useRef<ReturnType<typeof setTimeout> | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);

  // ověření tokenu; offline pokračujeme s lokálními otázkami
  useEffect(() => {
    let alive = true;
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    if (OFFLINE_DEMO) { Promise.resolve().then(() => alive && setPhase("intro")); return () => { alive = false; }; }
    fetch(`/api/v1/kiosk/sessions/${encodeURIComponent(token)}`, { cache: "no-store" })
      .then(async (r) => {
        if (!alive) return;
        if (r.status === 410 || r.status === 404) {
          setError(r.status === 410 ? "Tento odkaz už byl použit nebo vypršel. Požádejte sestru o nový QR kód." : "Odkaz není platný. Požádejte sestru o nový QR kód.");
          setPhase("error"); return;
        }
        if (r.ok) {
          const b = await r.json().catch(() => ({}));
          setWho(b.patient_display ?? ""); setMissing(Array.isArray(b.missing) ? b.missing : []);
          if (b.template && Array.isArray(b.template.questions)) setTpl(b.template);
        }
        setPhase("intro");
      })
      .catch(() => alive && setPhase("intro"));
    return () => { alive = false; };
  }, [token]);

  // stav sítě a offline fronta: dosílá se při startu, po obnovení spojení a každých 30 s
  useEffect(() => {
    const sync = () => { setOnline(navigator.onLine); setQueued(pendingCount()); };
    const flush = () => { sync(); flushQueue().then(sync).catch(() => {}); };
    flush();
    const t = setInterval(flush, 30_000);
    window.addEventListener("online", flush);
    window.addEventListener("offline", sync);
    window.addEventListener(QUEUE_EVENT, sync);
    return () => {
      clearInterval(t);
      window.removeEventListener("online", flush);
      window.removeEventListener("offline", sync);
      window.removeEventListener(QUEUE_EVENT, sync);
    };
  }, []);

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
    if (phase !== "done" || !handover || result?.unsaved) return;
    const t = setTimeout(() => setPhase("locked"), LOCK_AFTER_MS);
    return () => clearTimeout(t);
  }, [phase, handover, result]);

  // režim tablet: po „Děkujeme“, po chybě relace nebo když si pacient dotazník nevzal, se tablet vrátí do čekání na personál
  useEffect(() => {
    if (!tabletMode) return;
    const wait = phase === "error" ? 6_000 : phase === "locked" ? 1_500 : phase === "intro" ? 3 * 60_000 : null;
    if (wait === null) return;
    let t: ReturnType<typeof setTimeout>;
    const arm = () => { clearTimeout(t); t = setTimeout(() => router.replace("/tablet"), wait); };
    arm();
    if (phase !== "intro") return () => clearTimeout(t);
    window.addEventListener("pointerdown", arm);
    return () => { clearTimeout(t); window.removeEventListener("pointerdown", arm); };
  }, [tabletMode, phase, router]);

  // pacient odešel od rozpracovaného dotazníku: po 5 min bez dotyku se odpovědi smažou a tablet se vrátí na úvod
  useEffect(() => {
    if (!handover || !["ess", "custom", "body", "review"].includes(phase)) return;
    let t: ReturnType<typeof setTimeout>;
    const reset = () => {
      clearTimeout(t);
      t = setTimeout(() => {
        setAnswers({}); setCust({}); setQStep(0); setHeight(""); setWeight(""); setNeck(""); setWaist(""); setHip(""); setSys(""); setDia(""); setPulse(""); setStep(0); setFromReview(false); setPhase("intro");
      }, IDLE_RESET_MS);
    };
    reset();
    window.addEventListener("pointerdown", reset);
    window.addEventListener("keydown", reset);
    return () => { clearTimeout(t); window.removeEventListener("pointerdown", reset); window.removeEventListener("keydown", reset); };
  }, [handover, phase]);

  // čtečka obrazovky a klávesnice: po změně kroku fokus na nadpis
  useEffect(() => { headingRef.current?.focus(); }, [phase, step, qStep]);
  useEffect(() => () => { if (advance.current) clearTimeout(advance.current); }, []);

  const total = essTotal(answers);
  const h = num(height), w = num(weight), n = num(neck);
  const wa = num(waist), hi = num(hip), bs = num(sys), bd = num(dia), hr = num(pulse);
  // tlak: obě hodnoty, nebo žádná; horní vyšší než dolní (stejná kontrola je v backendu)
  const bpOk = (bs === null) === (bd === null) && (bs === null || bd === null || bs > bd);
  const bodyOk = inRange(h, 50, 250) && inRange(w, 20, 350) && inRange(n, 20, 80) && inRange(wa, 40, 250)
    && inRange(hi, 40, 250) && inRange(bs, 60, 260) && inRange(bd, 30, 160) && inRange(hr, 30, 220) && bpOk;
  const whr = bodyOk ? ratio(wa, hi) : null;
  const whtr = bodyOk ? ratio(wa, h) : null;
  const filled = [h, w, n, wa, hi, bs, bd, hr].some((v) => v !== null);
  const bmiValue = h !== null && w !== null && bodyOk ? bmi(h, w) : null;
  const phoneOk = !phone.trim() || /^\+?[\d ]{9,18}$/.test(phone.trim());
  const extra = missing.filter((m) => m === "phone" || m === "driving");
  const qs = tpl.questions;
  const hasBody = tpl.body || extra.length > 0;
  const customValue = (q: Question): CustomValue | null => {
    const v = cust[q.linkId];
    if (v === undefined || v === "") return null;
    if (q.type === "number") { const x = num(String(v)); return x !== null && Number.isFinite(x) && x >= 0 && x <= 100000 ? x : null; }
    return typeof v === "string" ? (v.trim() || null) : v;
  };
  const customOk = qs.every((q) => (cust[q.linkId] === undefined || cust[q.linkId] === "" ? !q.required : customValue(q) !== null));
  const afterEss = () => { if (qs.length) { setQStep(0); setPhase("custom"); } else setPhase(hasBody ? "body" : "review"); };
  const afterCustom = () => setPhase(hasBody ? "body" : "review");
  const beforeBody = () => { if (qs.length) { setQStep(qs.length - 1); setPhase("custom"); } else if (tpl.ess) { setStep(ESS_ITEMS.length - 1); setPhase("ess"); } else setPhase("intro"); };
  const start = () => { setStep(0); if (tpl.ess) setPhase("ess"); else if (qs.length) { setQStep(0); setPhase("custom"); } else setPhase(hasBody ? "body" : "review"); };
  const nextCustom = (i: number) => {
    if (fromReview) { setFromReview(false); setPhase("review"); return; }
    if (i < qs.length - 1) setQStep(i + 1); else afterCustom();
  };

  const pick = (index: number, v: 0 | 1 | 2 | 3) => {
    const id = ESS_ITEMS[index].linkId;
    setAnswers((a) => ({ ...a, [id]: v }));
    if (advance.current) clearTimeout(advance.current);
    // posun podle indexu otázky, ne podle aktuálního kroku: dvojí rychlé klepnutí nepřeskočí otázku
    advance.current = setTimeout(() => {
      if (fromReview) { setFromReview(false); setPhase("review"); return; }
      if (index < ESS_ITEMS.length - 1) setStep(index + 1);
      else afterEss();
    }, 220);
  };

  async function submit() {
    if ((tpl.ess && total === null) || !customOk || busy) return;
    setBusy(true);
    const custom = Object.fromEntries(qs.map((q) => [q.linkId, customValue(q)] as const).filter(([, v]) => v !== null)) as Record<string, CustomValue>;
    const payload: Payload = { answers: tpl.ess ? answers : {}, custom, height_cm: h, weight_kg: w, neck_cm: n, weight_method: "reported",
      waist_cm: wa, hip_cm: hi, bp_sys: bs, bp_dia: bd, heart_rate: hr,
      ...(phoneOk && phone.trim() && consent ? { phone: phone.trim(), sms_consent: true } : {}), ...(driving ? { driving } : {}) };
    if (OFFLINE_DEMO) { // offline demo build bez backendu (docs/20): skóre spočítá tablet, nic se neukládá
      setResult({ ess_total: total, label: total === null ? "" : essInterpretation(total).label, bmi: bmiValue, whr, whtr });
      setError(null); setPhase("done"); setBusy(false); return;
    }
    const r = await sendSubmit(token, payload);
    if (r.ok) {
      const b = r.body as { ess_total?: number; interpretation?: { label?: string }; bmi?: number | null; waist_hip_ratio?: number | null; waist_height_ratio?: number | null };
      setResult({ ess_total: b.ess_total ?? total, label: b.interpretation?.label ?? (total === null ? "" : essInterpretation(total).label), bmi: b.bmi ?? null,
        whr: b.waist_hip_ratio ?? null, whtr: b.waist_height_ratio ?? null });
    } else if (r.status === 404 || r.status === 410) {
      setError("Odkaz už byl použit nebo vypršel. Odpovědi se neuložily, požádejte sestru o nový QR kód."); setPhase("error"); setBusy(false); return;
    } else if (r.status === 422) {
      setError("Odpovědi nejdou uložit, zkontrolujte prosím zadané hodnoty."); setPhase("review"); setBusy(false); return;
    } else {
      const saved = enqueue(token, payload); // offline fronta
      setResult({ ess_total: total, label: total === null ? "" : essInterpretation(total).label, bmi: bmiValue, whr, whtr, queued: saved, unsaved: !saved });
    }
    setError(null); setPhase("done"); setBusy(false);
  }

  const shell = "mx-auto flex min-h-dvh w-full max-w-3xl flex-col px-5 pb-6 pt-[max(1.5rem,env(safe-area-inset-top))] text-foreground";
  const showStaff = handover && phase !== "loading";
  const top = (
    <>
      {showStaff && (
        <div className="fixed right-3 top-[max(0.75rem,env(safe-area-inset-top))] z-40">
          <button type="button" onClick={() => setUnlocking(true)} data-testid="tablet-staff"
            className="min-h-12 rounded-xl border border-line bg-white/90 px-4 text-base font-medium text-muted">Pro personál</button>
        </div>
      )}
      {unlocking && <Unlock onClose={() => setUnlocking(false)} onOk={() => router.push(tabletMode ? "/tablet?konec=1" : "/kiosk?hotovo=1")} />}
      {(!online || queued > 0) && phase !== "locked" && (
        <p aria-live="polite" data-testid="tablet-offline" className={`mb-4 rounded-xl px-4 py-3 text-base ${showStaff ? "mr-36" : ""} ${online ? "bg-sky-50 text-sky-800" : "bg-amber-50 text-amber-900"}`}>
          {!online ? "Tablet je bez připojení. Můžete pokračovat, odpovědi se uloží v tabletu." : `Odesílám uložené odpovědi z tabletu (${queued})…`}
        </p>
      )}
    </>
  );
  const big = "min-h-16 rounded-2xl px-8 text-xl font-semibold disabled:opacity-40";
  const primary = `${big} bg-primary text-white active:opacity-80`;
  const secondary = `${big} border-2 border-primary bg-white text-primary`;
  // nadpis vlevo uhýbá tlačítku „Pro personál“; vycentrované obrazovky ho mají pod ním
  const heading = (text: string, cls = "text-3xl font-bold", centered = false) =>
    <h1 ref={headingRef} tabIndex={-1} className={`${cls} outline-none ${showStaff && !centered ? "pr-36" : ""}`}>{text}</h1>;

  if (phase === "loading") return <main className={shell}><p className="m-auto text-xl text-muted">Načítám…</p></main>;

  if (phase === "locked") return (
    <main className={shell} data-testid="tablet-locked">
      {top}
      <div className="m-auto flex max-w-xl flex-col gap-4 text-center" role="status">
        <p className="text-6xl" aria-hidden="true">✓</p>
        {heading("Děkujeme, máte hotovo", "text-4xl font-bold", true)}
        <p className="text-2xl text-muted">Vraťte prosím tablet sestře.</p>
      </div>
    </main>
  );

  if (phase === "error") return (
    <main className={shell} data-testid="tablet-error">
      {top}
      <div className="m-auto flex max-w-md flex-col gap-4 text-center">
        <p role="alert" className="text-2xl font-semibold">{error}</p>
        {handover && <p className="text-lg text-muted">Vraťte prosím tablet sestře.</p>}
      </div>
    </main>
  );

  if (phase === "intro") return (
    <main className={shell} data-testid="tablet-intro">
      {top}
      <div className="m-auto flex max-w-xl flex-col gap-6 text-center">
        <span className="mx-auto"><Brand /></span>
        {heading(tpl.ess && !qs.length ? "Dotazník spavosti" : tpl.name, "text-4xl font-bold leading-tight", true)}
        <p className="text-xl leading-relaxed text-foreground/80">{tpl.ess && !qs.length
          ? "Dřímáte nebo usínáte v situacích, které budou následovat? Nejedná se o únavu. Otázky se týkají Vašeho běžného života v poslední době. Zabere to asi minutu."
          : `Odpovězte prosím na ${tpl.ess ? qs.length + 8 : qs.length} otázek. Otázky se týkají Vašeho běžného života v poslední době.`}</p>
        {who && <p className="text-lg text-muted">Pacient: {who}</p>}
        <button type="button" className={primary} onClick={start}>Začít</button>
      </div>
    </main>
  );

  if (phase === "ess") {
    const item = ESS_ITEMS[step];
    const answered = answers[item.linkId] !== undefined;
    return (
      <main className={shell} data-testid="tablet-ess">
        {top}
        <div className={`mb-6 ${showStaff ? "pr-36" : ""}`}>
          <p className="text-lg font-semibold">Otázka {step + 1} z {ESS_ITEMS.length}</p>
          <div role="progressbar" aria-label="Postup dotazníkem" aria-valuemin={1} aria-valuemax={ESS_ITEMS.length} aria-valuenow={step + 1}
            className="mt-2 h-3 overflow-hidden rounded-full bg-primary-soft">
            <div className="h-full rounded-full bg-primary transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${((step + 1) / ESS_ITEMS.length) * 100}%` }} />
          </div>
        </div>
        <fieldset className="flex flex-1 flex-col gap-5">
          <legend className="sr-only">{item.text}</legend>
          {heading(item.text, "text-3xl font-bold leading-snug")}
          <p className="-mt-2 text-lg text-muted">Jak je pravděpodobné, že byste dřímal/a nebo usnul/a?</p>
          <ReadAloud className="self-start" text={`${item.text}. Jak je pravděpodobné, že byste dřímal nebo usnul? ${ESS_ANSWERS.map((a) => `${a.value}: ${a.label}`).join(". ")}.`} />
          <div className="flex flex-col gap-3">
            {ESS_ANSWERS.map((a) => {
              const selected = answers[item.linkId] === a.value;
              return (
                <button key={a.value} type="button" aria-pressed={selected} data-testid={`ess-answer-${a.value}`} onClick={() => pick(step, a.value)}
                  className={`flex min-h-20 items-center gap-5 rounded-2xl border-2 px-6 py-3 text-left text-xl ${selected ? "border-primary bg-primary text-white" : "border-line bg-white active:bg-primary-soft"}`}>
                  <span className="w-8 shrink-0 text-center text-3xl font-bold tabular-nums">{a.value}</span><span>{a.label}</span>
                </button>
              );
            })}
          </div>
        </fieldset>
        <div className="mt-6 flex justify-between gap-3">
          {fromReview
            ? <button type="button" className={secondary} onClick={() => { setFromReview(false); setPhase("review"); }}>← Zpět na kontrolu</button>
            : <button type="button" className={secondary} disabled={step === 0} onClick={() => setStep((s) => Math.max(0, s - 1))}>← Zpět</button>}
          {answered && !fromReview && (
            <button type="button" className={primary} onClick={() => (step < ESS_ITEMS.length - 1 ? setStep(step + 1) : afterEss())}>Dál →</button>
          )}
        </div>
      </main>
    );
  }

  if (phase === "custom" && qs[qStep]) {
    const q = qs[qStep];
    const v = cust[q.linkId];
    const empty = v === undefined || v === "";
    const valid = empty ? !q.required : customValue(q) !== null;
    const choose = (val: CustomValue) => {
      setCust((c) => ({ ...c, [q.linkId]: val }));
      if (advance.current) clearTimeout(advance.current);
      advance.current = setTimeout(() => nextCustom(qStep), 220);
    };
    const choices: [string, CustomValue][] = q.type === "yesno" ? [["Ano", true], ["Ne", false]]
      : q.type === "choice" ? q.options.map((o) => [o, o]) : q.type === "scale" ? Array.from({ length: 11 }, (_, i) => [String(i), i]) : [];
    return (
      <main className={shell} data-testid="tablet-custom">
        {top}
        <div className={`mb-6 ${showStaff ? "pr-36" : ""}`}>
          <p className="text-lg font-semibold">Otázka {(tpl.ess ? ESS_ITEMS.length : 0) + qStep + 1} z {(tpl.ess ? ESS_ITEMS.length : 0) + qs.length}</p>
          <div role="progressbar" aria-label="Postup dotazníkem" aria-valuemin={1} aria-valuemax={qs.length} aria-valuenow={qStep + 1}
            className="mt-2 h-3 overflow-hidden rounded-full bg-primary-soft">
            <div className="h-full rounded-full bg-primary transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${((qStep + 1) / qs.length) * 100}%` }} />
          </div>
        </div>
        <form className="flex flex-1 flex-col gap-5" onSubmit={(e) => { e.preventDefault(); if (valid) nextCustom(qStep); }}>
          {heading(q.text, "text-3xl font-bold leading-snug")}
          {!q.required && <p className="-mt-2 text-lg text-muted">Nepovinná otázka, můžete přeskočit.</p>}
          <ReadAloud className="self-start" text={`${q.text}. ${choices.map(([l]) => l).join(". ")}`} />
          {choices.length > 0 && (
            <div className={q.type === "scale" ? "grid grid-cols-4 gap-3 sm:grid-cols-6" : "flex flex-col gap-3"}>
              {choices.map(([label, val]) => (
                <button key={label} type="button" aria-pressed={v === val} data-testid="custom-answer" onClick={() => choose(val)}
                  className={`min-h-20 rounded-2xl border-2 px-6 py-3 text-xl ${q.type === "scale" ? "text-center text-3xl font-bold tabular-nums" : "text-left"} ${v === val ? "border-primary bg-primary text-white" : "border-line bg-white active:bg-primary-soft"}`}>{label}</button>
              ))}
            </div>
          )}
          {q.type === "number" && (
            <input inputMode="decimal" autoComplete="off" value={String(v ?? "")} aria-label={q.text} data-testid="custom-input" aria-invalid={!valid || undefined}
              onChange={(e) => setCust((c) => ({ ...c, [q.linkId]: e.target.value.replace(/[^\d.,]/g, "").slice(0, 8) }))}
              className={`h-16 rounded-2xl border-2 px-5 text-2xl ${valid || empty ? "border-line" : "border-red-600"}`} />
          )}
          {q.type === "text" && (
            <textarea value={String(v ?? "")} maxLength={1000} rows={4} aria-label={q.text} data-testid="custom-input"
              onChange={(e) => setCust((c) => ({ ...c, [q.linkId]: e.target.value }))}
              className="rounded-2xl border-2 border-line px-5 py-4 text-xl" />
          )}
          <div className="mt-auto flex justify-between gap-3 pt-6">
            {fromReview
              ? <button type="button" className={secondary} onClick={() => { setFromReview(false); setPhase("review"); }}>← Zpět na kontrolu</button>
              : <button type="button" className={secondary} onClick={() => { if (qStep > 0) setQStep(qStep - 1); else if (tpl.ess) { setStep(ESS_ITEMS.length - 1); setPhase("ess"); } else setPhase("intro"); }}>← Zpět</button>}
            {(choices.length === 0 || !empty || !q.required) && !fromReview && (
              <button type="submit" className={primary} disabled={!valid} data-testid="custom-next">{empty ? "Přeskočit →" : "Dál →"}</button>
            )}
            {fromReview && choices.length === 0 && <button type="submit" className={primary} disabled={!valid}>Hotovo</button>}
          </div>
        </form>
      </main>
    );
  }

  if (phase === "body") return (
    <main className={shell} data-testid="tablet-body">
      {top}
      {heading(extra.length || (tpl.body && missing.includes("body")) ? "Doplňte prosím chybějící údaje" : "Výška a váha")}
      {tpl.body && <p className="mt-2 text-lg text-muted">{missing.includes("body") ? "Výšku a váhu u vás zatím nemáme aktuální. " : ""}Můžete přeskočit, sestra to změří. Hodnoty stačí přibližné.</p>}
      <form className="contents" onSubmit={(e) => { e.preventDefault(); if (bodyOk && phoneOk) setPhase("review"); }}>
        <div className="mt-6 flex flex-col gap-5">
          {tpl.body && ([
            ["Výška (cm)", height, setHeight, "numeric", "h", inRange(h, 50, 250), "50–250 cm"],
            ["Váha (kg)", weight, setWeight, "decimal", "w", inRange(w, 20, 350), "20–350 kg"],
            ["Obvod krku (cm), volitelné", neck, setNeck, "decimal", "n", inRange(n, 20, 80), "20–80 cm"],
            ["Obvod pasu (cm), volitelné", waist, setWaist, "decimal", "waist", inRange(wa, 40, 250), "40–250 cm"],
            ["Obvod boků (cm), volitelné", hip, setHip, "decimal", "hip", inRange(hi, 40, 250), "40–250 cm"],
            ["Krevní tlak horní (systolický), volitelné", sys, setSys, "numeric", "bp-sys", inRange(bs, 60, 260), "60–260 mmHg"],
            ["Krevní tlak dolní (diastolický), volitelné", dia, setDia, "numeric", "bp-dia", inRange(bd, 30, 160), "30–160 mmHg"],
            ["Tepová frekvence (tepů za minutu), volitelné", pulse, setPulse, "numeric", "hr", inRange(hr, 30, 220), "30–220 /min"],
          ] as const).map(([label, val, set, mode, id, ok, hint]) => (
            <label key={id} className="flex flex-col gap-2 text-xl font-semibold">
              {label}
              <input inputMode={mode} enterKeyHint={id === "hr" ? "done" : "next"} autoComplete="off" value={val} data-testid={`tablet-${id}`}
                onChange={(e) => set(e.target.value.replace(/[^\d.,]/g, "").slice(0, 6))} aria-invalid={!ok || undefined}
                className={`h-16 rounded-2xl border-2 px-5 text-2xl font-normal ${ok ? "border-line" : "border-red-600"}`} />
              {!ok && <span className="text-lg font-medium text-red-700">Zadejte hodnotu v rozmezí {hint}.</span>}
            </label>
          ))}
          {!bpOk && <p role="alert" className="text-lg font-medium text-red-700">Krevní tlak: vyplňte horní i dolní hodnotu, horní musí být vyšší.</p>}
          {(bmiValue !== null || whr !== null || whtr !== null) && (
            <p className="flex flex-wrap gap-x-6 gap-y-1 text-xl" aria-live="polite">
              {bmiValue !== null && <span>BMI: <strong data-testid="tablet-bmi">{cz(bmiValue)}</strong></span>}
              {whr !== null && <span>Pas / boky: <strong data-testid="tablet-whr">{cz2(whr)}</strong></span>}
              {whtr !== null && <span>Pas / výška: <strong data-testid="tablet-whtr">{cz2(whtr)}</strong></span>}
            </p>
          )}
          {missing.includes("driving") && (
            <fieldset className="flex flex-col gap-3" data-testid="tablet-driving">
              <legend className="mb-2 text-xl font-semibold">Řídíte motorové vozidlo?</legend>
              {DRIVING.map(([v, l]) => (
                <button key={v} type="button" aria-pressed={driving === v} onClick={() => setDriving(driving === v ? null : v)}
                  className={`min-h-16 rounded-2xl border-2 px-5 text-left text-xl ${driving === v ? "border-primary bg-primary-soft font-semibold" : "border-line"}`}>{l}</button>
              ))}
            </fieldset>
          )}
          {missing.includes("phone") && (
            <div className="flex flex-col gap-3">
              <label className="flex flex-col gap-2 text-xl font-semibold">Telefon pro upozornění (volitelné)
                <input inputMode="tel" autoComplete="off" value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d+ ]/g, "").slice(0, 18))}
                  placeholder="např. 777 123 456" data-testid="tablet-phone" aria-invalid={!phoneOk || undefined}
                  className={`h-16 rounded-2xl border-2 px-5 text-2xl font-normal ${phoneOk ? "border-line" : "border-red-600"}`} />
                {!phoneOk && <span className="text-lg font-medium text-red-700">Zadejte telefonní číslo, např. 777 123 456.</span>}
              </label>
              {phone.trim() && (
                <label className="flex min-h-16 items-center gap-4 rounded-2xl border-2 border-line px-5 text-lg">
                  <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="size-7 shrink-0" data-testid="tablet-consent" />
                  Souhlasím, aby mi ambulance posílala SMS, když přístroj delší dobu nepoužívám, a připomínky kontrol.
                </label>
              )}
            </div>
          )}
        </div>
        <div className="mt-auto flex justify-between gap-3 pt-8">
          <button type="button" className={secondary} onClick={beforeBody}>← Zpět</button>
          <button type="submit" className={primary} disabled={!bodyOk || !phoneOk}>{!filled && !phone.trim() && !driving ? "Přeskočit →" : "Dál →"}</button>
        </div>
      </form>
    </main>
  );

  if (phase === "review") return (
    <main className={shell} data-testid="tablet-review">
      {top}
      {heading("Zkontrolujte odpovědi")}
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-lg text-red-800">{error}</p>}
      <ul className="mt-5 flex flex-col divide-y divide-line rounded-2xl border border-line bg-white shadow-[var(--shadow-card)]">
        {tpl.ess && ESS_ITEMS.map((it, i) => (
          <li key={it.linkId}>
            <button type="button" onClick={() => { setStep(i); setFromReview(true); setPhase("ess"); }}
              aria-label={`${i + 1}. ${it.text}: odpověď ${answers[it.linkId] ?? "chybí"}. Změnit.`}
              className="flex min-h-14 w-full items-center justify-between gap-4 px-5 py-3 text-left text-lg">
              <span>{i + 1}. {it.text}</span><span className="text-2xl font-bold tabular-nums">{answers[it.linkId] ?? "–"}</span>
            </button>
          </li>
        ))}
        {qs.map((q, i) => {
          const val = customValue(q);
          return (
            <li key={q.linkId}>
              <button type="button" onClick={() => { setQStep(i); setFromReview(true); setPhase("custom"); }} data-testid="review-custom"
                aria-label={`${q.text}: odpověď ${val === null ? "chybí" : val === true ? "ano" : val === false ? "ne" : val}. Změnit.`}
                className="flex min-h-14 w-full items-center justify-between gap-4 px-5 py-3 text-left text-lg">
                <span>{q.text}</span>
                <span className="text-lg font-semibold">{val === null ? (q.required ? "chybí" : "–") : val === true ? "ano" : val === false ? "ne" : typeof val === "number" ? cz(val) : val}</span>
              </button>
            </li>
          );
        })}
        {tpl.body && <><li>
          <button type="button" onClick={() => setPhase("body")} className="flex min-h-14 w-full items-center justify-between gap-4 px-5 py-3 text-left text-lg">
            <span>Výška, váha, obvod krku</span>
            <span className="text-lg font-semibold">{h === null && w === null && n === null ? "nevyplněno" : [h !== null ? `${cz(h)} cm` : null, w !== null ? `${cz(w)} kg` : null, n !== null ? `krk ${cz(n)} cm` : null].filter(Boolean).join(" · ")}</span>
          </button>
        </li>
        <li>
          <button type="button" onClick={() => setPhase("body")} className="flex min-h-14 w-full items-center justify-between gap-4 px-5 py-3 text-left text-lg">
            <span>Pas, boky, tlak, tep</span>
            <span className="text-lg font-semibold">{wa === null && hi === null && bs === null && hr === null ? "nevyplněno" : [wa !== null ? `pas ${cz(wa)} cm` : null, hi !== null ? `boky ${cz(hi)} cm` : null, bs !== null && bd !== null ? `TK ${bs}/${bd}` : null, hr !== null ? `TF ${hr}/min` : null].filter(Boolean).join(" · ")}</span>
          </button>
        </li></>}
      </ul>
      <p className="mt-4 text-lg text-muted">Dotkněte se řádku, pokud chcete odpověď změnit.</p>
      <div className="mt-auto flex justify-between gap-3 pt-8">
        <button type="button" className={secondary} onClick={() => (hasBody ? setPhase("body") : beforeBody())}>← Zpět</button>
        <button type="button" className={primary} data-testid="tablet-submit" disabled={(tpl.ess && total === null) || !customOk || busy} onClick={submit}>{busy ? "Odesílám…" : "Odeslat"}</button>
      </div>
    </main>
  );

  return (
    <main className={shell} data-testid="tablet-done">
      {top}
      <div className="m-auto flex max-w-xl flex-col gap-5 text-center" role="status">
        <p className="text-6xl" aria-hidden="true">✓</p>
        {heading("Děkujeme", "text-4xl font-bold", true)}
        {result && <>
          {result.ess_total !== null && <p className="text-2xl">Skóre spavosti <strong data-testid="tablet-score">{result.ess_total}</strong> z 24</p>}
          {result.label && <p className="text-xl text-foreground/80">{result.label}</p>}
          {result.bmi !== null && <p className="text-xl text-foreground/80">BMI {cz(result.bmi)}</p>}
          {(result.whr != null || result.whtr != null) && (
            <p className="text-xl text-foreground/80" data-testid="tablet-ratios">
              {[result.whr != null ? `pas / boky ${cz2(result.whr)}` : null, result.whtr != null ? `pas / výška ${cz2(result.whtr)}` : null].filter(Boolean).join(" · ")}
            </p>
          )}
          <p className="text-lg text-muted">Výsledek s vámi probere lékař.</p>
          {result.queued && <p className="rounded-xl bg-amber-50 px-4 py-3 text-lg text-amber-900">Spojení se serverem chybí. Odpovědi jsou uložené v tabletu a odešlou se po obnovení spojení.</p>}
          {result.unsaved && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-lg text-red-800">Odpovědi se nepodařilo odeslat ani uložit. Ukažte prosím tuto obrazovku sestře.</p>}
        </>}
        {handover && <button type="button" className={`${primary} mt-2`} onClick={() => setPhase("locked")}>Hotovo</button>}
      </div>
    </main>
  );
}
