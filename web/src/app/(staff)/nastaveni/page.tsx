"use client";

// Nastavení a správa (jen lékař): stav systému, přístupy a role, tento tablet, prahy varování.
// Hesla se mění v prostředí hostingu (Vercel env), z prohlížeče se tajné údaje nikdy nezobrazují ani neukládají.
import { useEffect, useState } from "react";
import { Button, Card, ErrorBox } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { useRouter } from "next/navigation";
import { getDevice, setDevice, setTabletMode } from "@/lib/device";
import { QUEUE_EVENT, pendingCount } from "@/lib/offline-queue";
import { SimDot } from "@/components/sim-dot";

type Cfg = { auth: boolean; doctorPassword: boolean; nursePassword: boolean; sessionSecret: boolean; backendUrl: boolean; backendToken: boolean; offlineDemo: boolean; demoMode?: boolean; backendProbe?: { ok: boolean; status?: number; ms?: number; fhir?: string | null; code?: string; detail?: string } };
type NotifyCfg = { provider: string; patient_days: number; doctor_days: number; autorun: boolean; interval_min: number; webhook_configured: boolean; doctor_sms_configured: boolean; ambulance_phone_set: boolean; visit_reminder_days?: number[];
  visit_confirm_days?: number; followup_interval_days?: number };
type Dispatch = { sent: number; doctor_messages: unknown[]; failed: unknown[]; skipped: { reason: string }[] };
type Health = { status: string; fhir: string; version?: string; nis_active?: string };

// akce → [správce, lékař, sestra]
const MATRIX: [string, boolean, boolean, boolean][] = [
  ["Přehled, varování, seznam a detail pacientů (čtení)", true, true, true],
  ["Nahrát soubor k importu a prohlédnout náhled", true, true, true],
  ["Potvrdit import do záznamu", true, true, false],
  ["QR kód a předání tabletu pacientovi", true, true, true],
  ["Objednávky pomůcek (ePoukaz), kalendář, zprávy pacientů", true, true, true],
  ["Vyřídit varování", true, true, false],
  ["Zprávy: návrh, finalizace, odeslání do NIS", true, true, false],
  ["Integrace NIS a export", true, true, false],
  ["Nastavení tohoto zařízení a upozornění", true, true, false],
  ["Uživatelé: účty, role, hesla", true, false, false],
];

const THRESHOLDS: [string, string][] = [
  ["Nepoužívání PAP", "3 noci po sobě < 4 h nebo bez dat (v prvních 30 dnech terapie 2 noci)"],
  ["Nízká adherence", "< 70 % nocí ≥ 4 h za 30 dní (< 50 % = vysoká závažnost)"],
  ["Reziduální AHI", "> 10/h 3 noci po sobě"],
  ["Únik masky (ResMed)", "P95 > 24 l/min 3 noci po sobě"],
  ["Zhoršení ESS", "o 3 a více bodů nad posledním dotazníkem"],
  ["Chybějící data", "7 dní bez dat z cloudu"],
];

const Dot = ({ ok }: { ok: boolean }) => <span className={`mr-2 inline-block size-2.5 rounded-full ${ok ? "bg-emerald-600" : "bg-red-600"}`} aria-hidden="true" />;

export default function SettingsPage() {
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [health, setHealth] = useState<Health | null>(null);
  const [healthErr, setHealthErr] = useState<string | null>(null);
  const [device, setDeviceState] = useState("");
  const [saved, setSaved] = useState(false);
  const [queued, setQueued] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [notify, setNotify] = useState<NotifyCfg | null>(null);
  const [run, setRun] = useState<string | null>(null);

  const router = useRouter();
  const refreshQueue = () => setQueued(pendingCount());

  useEffect(() => {
    fetch("/api/admin/config", { cache: "no-store" }).then(async (r) => (r.ok ? setCfg(await r.json()) : setError("Konfiguraci smí zobrazit jen lékař."))).catch(() => setError("Konfigurace není dostupná."));
    api<Health>("/health").then(setHealth).catch((e: unknown) => setHealthErr(e instanceof ApiError ? e.message : "Backend neodpovídá."));
    api<NotifyCfg>("/notifications/config").then(setNotify).catch(() => setNotify(null));
    Promise.resolve().then(() => { setDeviceState(getDevice()); refreshQueue(); });
    const onQueue = () => setQueued(pendingCount());
    window.addEventListener(QUEUE_EVENT, onQueue);
    return () => window.removeEventListener(QUEUE_EVENT, onQueue);
  }, []);

  function save() {
    setDevice(device.trim());
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  }

  async function runNow() {
    setRun("Probíhá…");
    try {
      const r = await api<Dispatch>("/notifications/dispatch", { method: "POST" });
      const waiting = r.skipped.filter((s) => s.reason === "no_contact").length;
      setRun(`Odesláno SMS: ${r.sent}, zprávy lékaři: ${r.doctor_messages.length}, selhalo: ${r.failed.length}${waiting ? `, čeká na telefon a souhlas: ${waiting}` : ""}.`);
    } catch { setRun("Kontrola se nepodařila (backend neodpovídá)."); }
  }

  function clearQueue() {
    try { localStorage.removeItem("sf-queue"); } catch { /* bez úložiště */ }
    window.dispatchEvent(new Event(QUEUE_EVENT));
    refreshQueue();
  }

  // Toto zařízení se stane tabletem: pojmenuje se, zaregistruje a čeká, až mu personál pošle dotazník (Dotazník → tablet).
  function startTablet() {
    const n = device.replace(/\s+/g, " ").trim();
    if (!n) return;
    setTabletMode(n);
    router.push("/tablet");
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[1.85rem] font-bold">Nastavení a správa</h1>
        <p className="text-muted">Stav systému, přístupy a nastavení tohoto zařízení. Dostupné lékaři a správci.</p>
      </div>
      <ErrorBox error={error} />

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Stav systému">
          {health ? (
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
              <dt className="text-muted">Backend</dt><dd><Dot ok={health.status === "ok"} />{health.status === "ok" ? "běží" : health.status}</dd>
              <dt className="text-muted">FHIR server</dt><dd><Dot ok={health.fhir === "ok"} />{health.fhir === "ok" ? "připojen" : "nedostupný"}</dd>
              <dt className="text-muted">Aktivní NIS</dt><dd>{health.nis_active ?? "–"}</dd>
              <dt className="text-muted">Verze</dt><dd>{health.version ?? "–"}</dd>
            </dl>
          ) : <p className="text-muted">{healthErr ?? "Načítám…"}</p>}
          {healthErr && <p className="mt-3 rounded-lg bg-amber-50 p-3 text-amber-900">Backend neodpovídá, ukládání nového nefunguje.</p>}
          <SimDot show={!!healthErr} />
        </Card>

        <Card title="Přístupy">
          {cfg ? (
            <ul className="space-y-2">
              <li><Dot ok={cfg.auth} />Přihlášení {cfg.auth ? "zapnuto" : "VYPNUTO (web je veřejný!)"}</li>
              <li><Dot ok={cfg.doctorPassword} />Heslo lékaře {cfg.doctorPassword ? "nastaveno" : "chybí"} <span className="text-sm text-muted">(DOCTOR_PASSWORD)</span></li>
              <li><Dot ok={cfg.nursePassword} />Heslo sestry {cfg.nursePassword ? "nastaveno" : "chybí, sestra se nepřihlásí"} <span className="text-sm text-muted">(NURSE_PASSWORD)</span></li>
              <li><Dot ok={cfg.sessionSecret} />Klíč relací {cfg.sessionSecret ? "nastaven" : "odvozen z hesel, doporučeno nastavit"} <span className="text-sm text-muted">(SESSION_SECRET)</span></li>
              <li><Dot ok={cfg.backendUrl && cfg.backendToken} />Spojení s Raspberry Pi {cfg.backendUrl && cfg.backendToken ? "nastaveno" : "chybí BACKEND_URL nebo BACKEND_TOKEN"}</li>
              {cfg.backendProbe && (
                <li><Dot ok={cfg.backendProbe.ok} />{cfg.backendProbe.ok ? `Raspberry Pi odpovídá (${cfg.backendProbe.ms} ms${cfg.backendProbe.fhir ? `, FHIR ${cfg.backendProbe.fhir === "ok" ? "připojen" : "nedostupný"}` : ""})` : <>Raspberry Pi z Vercelu <strong>nedosažitelné</strong>: {cfg.backendProbe.detail}</>}</li>
              )}
              <li><Dot ok={!cfg.demoMode} />Demo režim pro porotu: <strong>{cfg.demoMode ? "ZAPNUT (/demo pustí kohokoli bez hesla s omezenými právy)" : "vypnut"}</strong> <span className="text-sm text-muted">(DEMO_MODE=1)</span></li>
              {cfg.offlineDemo && <li className="text-amber-800">Zapnut offline demo režim (NEXT_PUBLIC_DEMO_OFFLINE).</li>}
            </ul>
          ) : <p className="text-muted">Načítám…</p>}
          <p className="mt-4 text-sm text-muted">Hesla se mění v nastavení hostingu (Vercel, Environment Variables) a nasazením nové verze. Z prohlížeče se nezobrazují ani neukládají.</p>
        </Card>
      </div>

      <Card title="Upozornění na nepoužívání přístroje">
        {notify ? (
          <div className="space-y-3">
            <ul className="space-y-1">
              <li><Dot ok />Po <strong>{notify.patient_days} nocích</strong> bez užití (méně než 4 h) dostane pacient SMS.</li>
              <li><Dot ok />Po <strong>{notify.doctor_days} nocích</strong> přijde zpráva lékaři (v Přehledu{notify.doctor_sms_configured ? " a jako SMS" : ""}).</li>
              <li><Dot ok={!!notify.visit_reminder_days?.length} />Připomenutí kontroly SMS: {notify.visit_reminder_days?.length
                ? <><strong>{notify.visit_reminder_days.join(" a ")} {notify.visit_reminder_days.length === 1 && notify.visit_reminder_days[0] === 1 ? "den" : "dny"}</strong> předem (VISIT_REMINDER_DAYS){notify.ambulance_phone_set ? ", s telefonem ambulance" : ", bez telefonu ambulance (AMBULANCE_PHONE)"}.</>
                : "vypnuto (VISIT_REMINDER_DAYS)."}</li>
              <li><Dot ok={(notify.visit_confirm_days ?? 0) > 0} />Potvrzení účasti SMS: {(notify.visit_confirm_days ?? 0) > 0
                ? <><strong>{notify.visit_confirm_days} dny</strong> před termínem, platí jen odpověď „OK“ (VISIT_CONFIRM_DAYS).</> : "vypnuto (VISIT_CONFIRM_DAYS)."}</li>
              <li><Dot ok={(notify.followup_interval_days ?? 0) > 0} />Dotazníky mezi kontrolami: {(notify.followup_interval_days ?? 0) > 0
                ? <>odkaz na dotazník spavosti <strong>každých {notify.followup_interval_days} dní</strong> (FOLLOWUP_INTERVAL_DAYS).</> : "vypnuto (FOLLOWUP_INTERVAL_DAYS)."}</li>
              <li><Dot ok={notify.autorun} />Automatická kontrola {notify.autorun ? `každých ${notify.interval_min} min` : "VYPNUTA"}.</li>
              <li><Dot ok={notify.provider === "webhook" && notify.webhook_configured} />SMS brána: <strong>{notify.provider === "webhook" ? (notify.webhook_configured ? "připojena" : "chybí SMS_WEBHOOK_URL") : "nepřipojena"}</strong><SimDot show={notify.provider !== "webhook"} /></li>
            </ul>
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="secondary" onClick={runNow}>Spustit kontrolu teď</Button>
              {run && <span role="status" className="text-muted">{run}</span>}
            </div>
            <p className="text-sm text-muted">Telefon a souhlas pacienta se zadává v jeho detailu. Bez souhlasu SMS neodejde, zpráva lékaři ano. Každý krok se pošle jednou za sérii nocí.</p>
          </div>
        ) : <p className="text-muted">Nastavení upozornění není dostupné (backend neodpovídá).</p>}
      </Card>

      <Card title="Tento tablet" description="Nastavení zařízení, na kterém pacienti vyplňují dotazník">
        <div id="tablet" className="scroll-mt-6" />
        <p className="mb-3 max-w-3xl text-muted">Pojmenujte toto zařízení, např. „Ambulance 2“, a přepněte ho do režimu tablet. Tablet pak čeká a personál mu z jiného počítače jedním klikem pošle dotazník pro vybraného pacienta (Dotazník pro pacienta → Odeslat na tablet). Název se ukáže i v přehledu odeslaných dotazníků.</p>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm font-medium">Název tabletu
            <input value={device} maxLength={40} onChange={(e) => setDeviceState(e.target.value)} placeholder="např. Ambulance 2" data-testid="settings-tablet-name"
              className="min-h-11 w-72 max-w-full rounded-lg border border-line px-3 text-base font-normal" />
          </label>
          <Button onClick={startTablet} disabled={!device.trim()}>Přepnout do režimu tablet</Button>
          <Button variant="secondary" onClick={save} disabled={!device.trim()}>Jen uložit název</Button>
          {saved && <span role="status" className="text-ok">Uloženo na tomto zařízení.</span>}
        </div>
        <p className="mt-2 text-sm text-muted">Režim tablet ukončíte na tabletu tlačítkem „Pro personál“ a heslem.</p>
        <div className="mt-5 border-t border-line pt-4">
          <p><strong>{queued}</strong> neodeslaných dotazníků v paměti tohoto zařízení {queued > 0 && <span className="text-muted">(odešlou se po obnovení spojení)</span>}</p>
          {queued > 0 && <Button variant="danger" className="mt-2" onClick={clearQueue}>Smazat z paměti tabletu</Button>}
        </div>
        <p className="mt-4 rounded-lg bg-primary-soft p-3 text-sm">Tip pro iPad ve stálém provozu: Nastavení → Zpřístupnění → Řízený přístup, a v Safari „Přidat na plochu“. Pacient pak nemůže opustit dotazník.</p>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Role a oprávnění">
          <div role="region" aria-label="Tabulka oprávnění" tabIndex={0} className="overflow-x-auto">
            <table className="w-full min-w-[420px] text-[0.95rem]">
              <thead><tr className="text-left text-sm text-muted"><th className="py-2 pr-3 font-medium">Akce</th><th className="px-2 font-medium">Správce</th><th className="px-2 font-medium">Lékař</th><th className="px-2 font-medium">Sestra</th></tr></thead>
              <tbody>
                {MATRIX.map(([a, ad, d, n]) => (
                  <tr key={a} className="border-t border-line">
                    <td className="py-2 pr-3">{a}</td>
                    <td className="px-2">{ad ? <span aria-label="ano">✓</span> : <span aria-label="ne" className="text-muted">–</span>}</td>
                    <td className="px-2">{d ? <span aria-label="ano">✓</span> : <span aria-label="ne" className="text-muted">–</span>}</td>
                    <td className="px-2">{n ? <span aria-label="ano">✓</span> : <span aria-label="ne" className="text-muted">–</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card title="Prahy varování">
          <ul className="space-y-2 text-[0.95rem]">
            {THRESHOLDS.map(([k, v]) => <li key={k}><strong>{k}:</strong> <span className="text-muted">{v}</span></li>)}
          </ul>
          <p className="mt-3 text-sm text-muted">Výchozí prahy podle výrobců, AASM a ATS (docs/05 §4.4). Mění se v konfiguraci backendu, ne v prohlížeči.</p>
        </Card>
      </div>
    </div>
  );
}
