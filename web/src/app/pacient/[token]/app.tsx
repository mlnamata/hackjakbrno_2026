"use client";

// Pacientská aplikace (PWA, issue #39): jak jsem na tom s terapií, upozornění, další kontrola.
// Jazyk pro laiky, velké písmo. Bez sítě se zobrazí poslední uložená data.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useForceLight } from "@/components/theme-toggle";
import { Brand } from "@/components/logo";
import { forgetAppToken, rememberAppToken } from "@/lib/patient-app";
import { PatientAppointments } from "@/components/patient-appointments";

type Notification = { id: string; created_at: string | null; kind: "non_use" | "visit" | "questionnaire" | "info" | "aids" | "message"; title: string; text: string; read: boolean };
type Summary = {
  patient_display: string;
  last_night: { date: string; usage_h: number | null; ok: boolean } | null;
  adherence_7d: number | null; adherence_30d: number | null; next_visit: string | null;
  notifications: Notification[];
};

const cacheKey = (t: string) => `sf-app-${t}`;
const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* bez úložiště */ } },
};

const hours = (h: number) => `${Math.floor(h)} h ${String(Math.round((h % 1) * 60)).padStart(2, "0")} min`;
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("cs-CZ", { day: "numeric", month: "long", year: "numeric" });

function Ring({ value, ok }: { value: number; ok: boolean }) {
  const r = 52, c = 2 * Math.PI * r, pct = Math.min(value / 8, 1);
  return (
    <svg viewBox="0 0 128 128" width="150" height="150" role="img" aria-label={`Včera v noci ${hours(value)} s přístrojem`}>
      <circle cx="64" cy="64" r={r} fill="none" stroke="var(--night-none)" strokeWidth="12" />
      <circle cx="64" cy="64" r={r} fill="none" stroke={ok ? "var(--night-full)" : "var(--warn)"} strokeWidth="12" strokeLinecap="round"
        strokeDasharray={`${c * pct} ${c}`} transform="rotate(-90 64 64)" />
      <text x="64" y="64" textAnchor="middle" fontSize="26" fontWeight="700" fill="var(--foreground)">{Math.floor(value)}h {String(Math.round((value % 1) * 60)).padStart(2, "0")}</text>
      <text x="64" y="86" textAnchor="middle" fontSize="12" fill="var(--muted)">cíl 4 h a více</text>
    </svg>
  );
}

type Sick = { excused_nights: number; open_episode: { id: number; date_from: string } | null; long_sickness: boolean; max_nights: number };

/** „Jsem nemocný/á“: noci nemoci se do plnění plánu nepočítají (nejvýš 14 nocí, docs/28 §F4). */
function SickCard({ token }: { token: string }) {
  const [s, setS] = useState<Sick | null>(null);
  const base = `/api/v1/patient-app/${encodeURIComponent(token)}`;
  const load = useCallback(() => { fetch(`${base}/sick`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then(setS).catch(() => undefined); }, [base]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);
  async function recovered() {
    if (!s?.open_episode) return;
    await fetch(`${base}/diary/${s.open_episode.id}/close`, { method: "POST" }).catch(() => undefined);
    load();
  }
  if (!s) return null;
  if (s.open_episode) return (
    <section className="rounded-2xl border-2 border-sky-200 bg-sky-50 p-5" data-testid="sick-open">
      <h2 className="text-lg font-bold">Jste nemocný/á od {new Date(s.open_episode.date_from).toLocaleDateString("cs-CZ")}</h2>
      <p className="mt-1 text-[17px] leading-snug">Noci v nemoci se do plnění plánu nepočítají (nejvýš {s.max_nights} nocí){s.long_sickness ? ". Nemoc trvá déle, lékař to posoudí." : "."}</p>
      <button type="button" onClick={recovered} className="mt-3 h-12 rounded-xl bg-primary px-5 text-base font-semibold text-white">Už jsem zdravý/á</button>
    </section>
  );
  return (
    <Link href={`/pacient/${token}/denik?nemoc=1`} data-testid="app-sick" className="flex min-h-14 items-center justify-center rounded-2xl border-2 border-line bg-white px-4 text-[17px] font-semibold text-primary">
      Jsem nemocný/á, přístroj teď nepoužívám
    </Link>
  );
}

// Návod „Přidat na plochu“: jen když aplikace neběží z ikony na ploše; zavřený se už neukáže.
function InstallHint() {
  const [show, setShow] = useState(false);
  const [ios, setIos] = useState(false);
  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
    let hidden = false;
    try { hidden = localStorage.getItem("sf-install-hint") === "0"; } catch { /* bez úložiště */ }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- režim zobrazení zná jen prohlížeč
    setIos(/iPhone|iPad|iPod/.test(navigator.userAgent)); setShow(!standalone && !hidden);
  }, []);
  if (!show) return null;
  return (
    <section className="rounded-2xl border border-line bg-white shadow-[var(--shadow-card)] p-5" data-testid="install-hint">
      <h2 className="text-lg font-bold">Přidejte si aplikaci na plochu</h2>
      <p className="mt-1 text-[17px] leading-snug">
        {ios ? <>Klepněte dole na <strong>Sdílet</strong> (čtvereček se šipkou) a vyberte <strong>Přidat na plochu</strong>.</>
          : <>Klepněte nahoře na <strong>⋮</strong> a vyberte <strong>Přidat na plochu</strong> nebo <strong>Instalovat aplikaci</strong>.</>}
        {" "}Pak ji otevírejte ikonou ClinicFlow, přihlašovat se nemusíte.
      </p>
      <button type="button" onClick={() => { setShow(false); try { localStorage.setItem("sf-install-hint", "0"); } catch { /* bez úložiště */ } }}
        className="mt-3 h-12 rounded-xl border-2 border-primary px-5 text-base font-semibold text-primary">Už mám, skrýt</button>
    </section>
  );
}

export function PatientApp({ token }: { token: string }) {
  useForceLight();
  const [data, setData] = useState<Summary | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "cached" | "error">("loading");
  const [read, setRead] = useState<Set<string>>(new Set());
  const [pre, setPre] = useState<{ due: boolean; already_submitted: boolean } | null>(null);
  const [essBusy, setEssBusy] = useState(false);
  const [essErr, setEssErr] = useState<string | null>(null);
  const router = useRouter();

  // dotazník před kontrolou: jednorázová relace pro tohoto pacienta (ne demo pacienta), viz docs/04 §5
  async function startEss() {
    setEssBusy(true); setEssErr(null);
    try {
      const r = await fetch(`/api/v1/patient-app/${encodeURIComponent(token)}/ess-session`, { method: "POST", cache: "no-store" });
      if (r.ok) { router.push((await r.json()).url); return; }
      setEssErr("Dotazník se teď nepodařilo otevřít. Zkuste to prosím později.");
    } catch {
      setEssErr("Telefon je bez připojení. Dotazník otevřete, až bude připojení.");
    }
    setEssBusy(false);
  }

  useEffect(() => {
    let alive = true;
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    fetch(`/api/v1/patient-app/${encodeURIComponent(token)}/precheck`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null)).then((j) => alive && setPre(j)).catch(() => undefined);
    (async () => {
      try {
        const r = await fetch(`/api/v1/patient-app/${encodeURIComponent(token)}/summary`, { cache: "no-store" });
        if (r.ok) { const d = (await r.json()) as Summary; store.set(cacheKey(token), JSON.stringify(d)); rememberAppToken(token); if (alive) { setData(d); setState("ok"); } return; }
        if (r.status === 404) forgetAppToken(); // odkaz zneplatněn (nový QR kód): telefon zapomene starý
        if (r.status === 404) { if (alive) setState("error"); return; }
      } catch { /* offline */ }
      const cached = store.get(cacheKey(token));
      if (cached && alive) { setData(JSON.parse(cached)); setState("cached"); return; }
      if (token.startsWith("demo-")) {
        const m = (await import("@/mock/patient-app-summary-S011.json")).default as Summary;
        if (alive) { setData(m); setState("cached"); }
      } else if (alive) setState("error");
    })();
    return () => { alive = false; };
  }, [token]);

  if (state === "loading") return <main className="mx-auto max-w-md p-8 text-xl text-muted">Načítám…</main>;
  if (state === "error" || !data) return (
    <main className="mx-auto flex max-w-md flex-col gap-4 p-8 text-xl">
      <p role="alert">Odkaz není platný. Požádejte ambulanci o nový.</p>
      <Link href="/pacient/nia" className="flex min-h-14 items-center justify-center rounded-xl bg-primary px-4 text-[17px] font-semibold text-white">Přihlásit se přes Identitu občana</Link>
    </main>
  );

  const unread = data.notifications.filter((n) => !n.read && !read.has(n.id));
  const night = data.last_night;
  const pct = data.adherence_30d;

  return (
    <div className="min-h-dvh bg-surface">
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-5 px-4 pb-6 pt-[max(1.5rem,env(safe-area-inset-top))] text-foreground">
      <header>
        <Brand sub="Spánková ambulance" />
        <h1 className="mt-5 text-3xl font-bold leading-tight">Vaše terapie</h1>
        <p className="mt-1 text-muted">{data.patient_display}{state === "cached" && " · zobrazena poslední uložená data"}</p>
      </header>

      <InstallHint />
      <SickCard token={token} />

      {unread.map((n) => (
        <section key={n.id} role="alert" className="rounded-2xl border-2 border-amber-200 bg-warn-soft p-4">
          <h2 className="text-lg font-bold text-amber-900">{n.title}</h2>
          <p className="mt-1 text-[17px] leading-relaxed text-amber-900">{n.text}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => setRead((s) => new Set(s).add(n.id))} className="h-12 rounded-xl bg-amber-900 px-5 text-base font-semibold text-white">Rozumím</button>
            {n.kind === "aids" && <Link href={`/pacient/${token}/pomucky`} className="flex h-12 items-center rounded-xl border-2 border-slate-800 px-4 text-base font-semibold text-slate-900">Moje žádosti o pomůcky</Link>}
            {n.kind === "message" && <Link href={`/pacient/${token}/zpravy`} className="flex h-12 items-center rounded-xl border-2 border-amber-900 px-4 text-base font-semibold text-amber-900">Otevřít zprávy</Link>}
            {n.kind === "non_use" && <Link href={`/pacient/${token}/denik`} className="flex h-12 items-center rounded-xl border-2 border-amber-900 px-4 text-base font-semibold text-amber-900">Zapsat důvod do deníku</Link>}
          </div>
        </section>
      ))}

      <section className="flex items-center gap-5 rounded-2xl border border-line bg-white shadow-[var(--shadow-card)] p-5">
        {night && night.usage_h !== null ? <Ring value={night.usage_h} ok={night.ok} /> : <div className="size-[150px] shrink-0" />}
        <div>
          <h2 className="text-lg font-bold">Poslední noc</h2>
          {night && night.usage_h !== null ? (
            <p className="mt-1 text-[17px] leading-snug">
              {night.ok ? "Skvěle, přístroj jste používal(a) dost dlouho." : "Přístroj jste používal(a) kratší dobu, než je cílem."}
              <span className="mt-1 block text-sm text-muted">{fmtDate(night.date)}</span>
            </p>
          ) : <p className="mt-1 text-muted">údaj chybí</p>}
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-white shadow-[var(--shadow-card)] p-5">
        <h2 className="text-lg font-bold">Poslední měsíc</h2>
        <p className="mt-1 text-[17px] leading-snug">
          {pct === null ? "údaj chybí" : <>V <strong>{Math.round(pct)} %</strong> nocí jste přístroj používal(a) alespoň 4 hodiny. {pct >= 70 ? "To je dobrý výsledek." : "Cílem je alespoň 70 % nocí."}</>}
        </p>
        <div className="mt-3 h-3 overflow-hidden rounded-full bg-[var(--night-none)]" aria-hidden="true">
          <div className={`h-full rounded-full ${pct !== null && pct >= 70 ? "bg-primary" : "bg-warn"}`} style={{ width: `${Math.min(pct ?? 0, 100)}%` }} />
        </div>
      </section>

      <nav aria-label="Další možnosti" className="grid grid-cols-2 gap-3 min-[420px]:grid-cols-3">
        <Link href={`/pacient/${token}/hodnoty`} data-testid="app-values" className="flex min-h-24 flex-col justify-center rounded-2xl border border-line bg-white shadow-[var(--shadow-card)] p-4">
          <span className="text-lg font-bold text-primary">Moje hodnoty</span><span className="text-[15px] text-muted">noci, AHI, únik, spavost</span>
        </Link>
        <Link href={`/pacient/${token}/pomucky`} data-testid="app-aids" className="flex min-h-24 flex-col justify-center rounded-2xl border border-line bg-white shadow-[var(--shadow-card)] p-4">
          <span className="text-lg font-bold text-primary">Pomůcky</span><span className="text-[15px] text-muted">požádat o masku, filtry</span>
        </Link>
        <Link href={`/pacient/${token}/zpravy`} data-testid="app-messages" className="flex min-h-24 flex-col justify-center rounded-2xl border border-line bg-white shadow-[var(--shadow-card)] p-4">
          <span className="text-lg font-bold text-primary">Zprávy</span><span className="text-[15px] text-muted">napsat lékaři a sestře</span>
        </Link>
        <Link href={`/pacient/${token}/nastaveni`} data-testid="app-settings" className="flex min-h-24 flex-col justify-center rounded-2xl border border-line bg-white shadow-[var(--shadow-card)] p-4">
          <span className="text-lg font-bold text-primary">Upozornění</span><span className="text-[15px] text-muted">e-mailem, když je něco nového</span>
        </Link>
        <Link href={`/pacient/${token}/poznamky`} data-testid="app-notes" className="flex min-h-24 flex-col justify-center rounded-2xl border border-line bg-white shadow-[var(--shadow-card)] p-4">
          <span className="text-lg font-bold text-primary">Poznámky</span><span className="text-[15px] text-muted">jako notes, i pro lékaře</span>
        </Link>
        <Link href={`/pacient/${token}/denik`} data-testid="app-diary" className="flex min-h-24 flex-col justify-center rounded-2xl border border-line bg-white shadow-[var(--shadow-card)] p-4">
          <span className="text-lg font-bold text-primary">Můj deník</span><span className="text-[15px] text-muted">nemoc, potíže s maskou</span>
        </Link>
      </nav>

      <PatientAppointments token={token} />

      <section className="rounded-2xl border border-line bg-white shadow-[var(--shadow-card)] p-5">
        <h2 className="text-lg font-bold">Další kontrola</h2>
        <p className="mt-1 text-[17px]">{data.next_visit ? fmtDate(data.next_visit) : "údaj chybí"}</p>
        {pre?.due ? (
          <>
        {pre?.due && !pre.already_submitted && (
          <Link href={`/pacient/${token}/pred-kontrolou`} className="mt-3 flex min-h-14 items-center justify-center rounded-lg bg-primary px-4 py-2 text-center text-[17px] font-semibold text-white">Vyplnit dotazník před kontrolou (2 minuty)</Link>
        )}
        {pre?.already_submitted && (
          <p className="mt-3 rounded-lg bg-emerald-50 p-3 text-[17px] text-emerald-800">
            Dotazník před kontrolou jste odeslal(a), děkujeme.{" "}
            <Link href={`/pacient/${token}/pred-kontrolou`} className="font-semibold underline">Změnit odpovědi</Link>
          </p>
        )}
          </>
        ) : (
          <>
        <button type="button" onClick={startEss} disabled={essBusy} data-testid="app-ess"
          className="mt-3 flex min-h-14 w-full items-center justify-center rounded-xl bg-primary px-4 py-2 text-center text-[17px] font-semibold text-white disabled:opacity-50">
          {essBusy ? "Otevírám dotazník…" : "Vyplnit dotazník spavosti před kontrolou"}
        </button>
        {essErr && <p role="alert" className="mt-2 text-[15px] text-red-700">{essErr}</p>}
          </>
        )}
      </section>

      {data.notifications.length > 0 && (
        <section className="rounded-2xl border border-line bg-white shadow-[var(--shadow-card)] p-5">
          <h2 className="text-lg font-bold">Zprávy z ambulance</h2>
          <ul className="mt-2 flex flex-col divide-y divide-line">
            {data.notifications.map((n) => (
              <li key={n.id} className="py-3">
                <div className="font-semibold">{n.title}</div>
                <div className="text-[15px] text-muted">{n.text}</div>
                {n.created_at && <div className="mt-1 text-xs text-muted">{fmtDate(n.created_at)}</div>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <button type="button" onClick={() => { forgetAppToken(); router.replace("/pacient?odhlaseno=1"); }} className="mt-auto min-h-11 text-[15px] font-semibold text-primary">Odhlásit z tohoto telefonu</button>
      <p className="text-center text-xs text-muted">Při zdravotních potížích volejte ambulanci nebo linku 155. Aplikace nenahrazuje lékaře.</p>
    </main>
    </div>
  );
}
