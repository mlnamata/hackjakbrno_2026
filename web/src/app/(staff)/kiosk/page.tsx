"use client";

// Dotazník pro pacienta (issues #40, #33): pacient se vybírá v pop-upu (stejném jako Vyhledání pacienta, Alt+P).
// U pacienta jsou akce: Předat tablet (pod výsledky se ukážou tablety v režimu tablet), Otevřít zde (tento počítač
// se zamkne na dotazníku) a QR pro telefon. Odeslané dotazníky se objeví v přehledu níže a v Přehledu lékaře.
import QRCode from "qrcode";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { PencilLine, Search } from "@/components/icons";
import { Button, Card, ErrorBox } from "@/components/ui";
import { KIOSK_SEARCH_EVENT, PatientSearch, type Picked } from "@/components/patient-search";
import { SubmissionsFeed } from "@/components/submissions";
import { TabletPicker } from "@/components/tablet-picker";
import { api, postJson } from "@/lib/api";
import { getDevice } from "@/lib/device";
import { QUEUE_EVENT, flushQueue, pendingCount } from "@/lib/offline-queue";

type Session = { token: string; url: string; expires_at: string | null; patient_display: string; sim: boolean };
type Status = "waiting" | "filled" | "expired";
type Mode = "here" | "qr" | "demo" | "demo-here";
type Tpl = { id: string; name: string; builtin: boolean };
const TPL_KEY = "sf-kiosk-questionnaire"; // naposledy zvolená varianta na tomto počítači

function Kiosk() {
  const router = useRouter();
  const done = useSearchParams().get("hotovo") === "1";
  const [searchOpen, setSearchOpen] = useState(false);
  const [handover, setHandover] = useState<Picked | null>(null); // pacient, pro kterého se vybírá tablet (pod pop-upem)
  const [session, setSession] = useState<Session | null>(null);
  const [qr, setQr] = useState("");
  const [status, setStatus] = useState<Status>("waiting");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [now, setNow] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const [queued, setQueued] = useState(0);
  const [tpls, setTpls] = useState<Tpl[]>([]);
  const [tplId, setTplId] = useState("vstupni");
  useEffect(() => {
    api<Tpl[]>("/questionnaires").then((r) => {
      setTpls(r);
      let saved: string | null = null;
      try { saved = localStorage.getItem(TPL_KEY); } catch { /* bez úložiště výchozí */ }
      if (saved && r.some((t) => t.id === saved)) setTplId(saved);
    }).catch(() => {});
  }, []);
  const chooseTpl = (id: string) => { setTplId(id); try { localStorage.setItem(TPL_KEY, id); } catch { /* nevadí */ } };

  // odpovědi uložené v tabletu při výpadku spojení se dosílají i odtud (tablet se vrátil k sestře)
  useEffect(() => {
    const sync = () => setQueued(pendingCount());
    const flush = () => { sync(); flushQueue().then(sync).catch(() => {}); };
    flush();
    const t = setInterval(flush, 15_000);
    window.addEventListener("online", flush);
    window.addEventListener(QUEUE_EVENT, sync);
    const open = () => setSearchOpen(true); // Alt+P na této stránce otevře výběr pacienta pro dotazník
    window.addEventListener(KIOSK_SEARCH_EVENT, open);
    return () => { clearInterval(t); window.removeEventListener("online", flush); window.removeEventListener(QUEUE_EVENT, sync); window.removeEventListener(KIOSK_SEARCH_EVENT, open); };
  }, []);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  const create = useCallback(async (mode: Mode, patient?: Picked) => {
    setBusy(true); setErr(null); setStatus("waiting");
    let s: Session;
    if (mode === "demo" || mode === "demo-here") {
      s = { token: "demo", url: "/dotaznik/demo", expires_at: null, patient_display: "Demo relace pro porotu (pacient S900)", sim: true };
    } else {
      try {
        const b = await postJson<{ token: string; url: string; expires_at: string; patient_display?: string }>("/kiosk/sessions", { patient_id: patient!.id, questionnaire: tplId, device: getDevice() || undefined });
        s = { token: b.token, url: b.url, expires_at: b.expires_at ?? null, patient_display: b.patient_display ?? patient!.display, sim: false };
      } catch (e) {
        // bez relace by se odpovědi zapsaly k jinému (demo) pacientovi, proto raději chyba
        setErr(`Relaci dotazníku se nepodařilo vytvořit (${e instanceof Error ? e.message : "backend neodpovídá"}). Zkontrolujte spojení s Pi, nebo pro ukázku použijte Demo.`);
        setBusy(false); return;
      }
    }
    setSearchOpen(false); setHandover(null);
    if (mode === "here" || mode === "demo-here") { setBusy(false); setSession(null); router.push(`${s.url}?predani=1`); return; }
    setQr(await QRCode.toDataURL(`${window.location.origin}${s.url}`, { margin: 1, width: 560, color: { dark: "#1d3a6b", light: "#FFFFFF" } }));
    setSession(s); setBusy(false);
  }, [router, tplId]);

  // QR relace: použitý token = backend vrátí 410, tedy pacient odeslal odpovědi
  useEffect(() => {
    if (timer.current) clearInterval(timer.current);
    if (!session || session.sim) return;
    timer.current = setInterval(async () => {
      try {
        const r = await fetch(`/api/v1/kiosk/sessions/${session.token}`, { cache: "no-store" });
        if (r.status === 410) setStatus(session.expires_at && new Date(session.expires_at).getTime() < Date.now() ? "expired" : "filled");
      } catch { /* zkusíme znovu */ }
    }, 3000);
    return () => { if (timer.current) clearInterval(timer.current); };
  }, [session]);

  const left = session?.expires_at && now ? Math.max(0, Math.floor((new Date(session.expires_at).getTime() - now) / 1000)) : null;
  const mmss = left === null ? "" : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;

  const actions = (p: Picked) => (
    <>
      <Button size="sm" disabled={busy} onClick={() => setHandover(p)}>Předat tablet</Button>
      <Button size="sm" variant="secondary" disabled={busy} onClick={() => create("here", p)}>Otevřít zde</Button>
      <Button size="sm" variant="ghost" disabled={busy} onClick={() => create("qr", p)}>QR pro telefon</Button>
    </>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[1.85rem] font-bold">Dotazník pro pacienta</h1>
        <p className="max-w-3xl text-muted">Vyberte pacienta a pošlete mu dotazník na tablet, otevřete ho na tomto počítači, nebo ukažte QR kód pro jeho telefon. Odpovědi (ESS, výška, váha a další otázky podle varianty) se zapíšou přímo do záznamu a lékař je uvidí v přehledu.</p>
      </div>
      {done && <p role="status" className="rounded-lg bg-emerald-50 p-3 font-medium text-emerald-800">Tablet je zpátky u personálu. Pacientova odpověď je v přehledu níže.</p>}
      <ErrorBox error={err} />
      {queued > 0 && <p role="status" data-testid="kiosk-queue" className="rounded-lg bg-amber-50 p-3 font-medium text-amber-900">V tomto tabletu čeká {queued === 1 ? "1 dotazník" : queued < 5 ? `${queued} dotazníky` : `${queued} dotazníků`} na odeslání (byl výpadek spojení). Odešlou se samy, jakmile bude spojení se serverem.</p>}

      <Card title="Nový dotazník">
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <label className="flex min-w-64 flex-1 flex-col gap-1 text-sm font-semibold sm:max-w-md">Varianta dotazníku
            <select value={tplId} onChange={(e) => chooseTpl(e.target.value)} data-testid="kiosk-template"
              className="h-11 rounded-md border border-line bg-white px-3 text-[16px] font-normal">
              {(tpls.length ? tpls : [{ id: "vstupni", name: "Vstupní dotazník (ESS, výška, váha)", builtin: true }]).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <Link href="/kiosk/dotazniky" data-testid="kiosk-edit-templates"
            className="inline-flex min-h-11 items-center gap-2 rounded-md border border-line px-4 font-semibold text-primary hover:bg-primary-soft">
            <PencilLine className="size-4" aria-hidden="true" />Upravit dotazníky
          </Link>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => setSearchOpen(true)} data-testid="kiosk-pick"
            className="inline-flex min-h-14 items-center gap-3 rounded-lg bg-primary px-6 text-[1.05rem] font-semibold text-white hover:brightness-110">
            <Search aria-hidden="true" className="size-5" />Vybrat pacienta
            <kbd className="rounded border border-white/40 px-1.5 text-[0.75rem] font-normal">Alt+P</kbd>
          </button>
          <Button variant="ghost" disabled={busy} onClick={() => create("demo-here")}>Demo tablet</Button>
          <Button variant="ghost" disabled={busy} onClick={() => create("demo")}>Demo QR</Button>
        </div>
        <p className="mt-3 text-sm text-muted">
          V okně najdete pacienta podle jména, rodného čísla nebo ID (i z nemocničního systému) a zvolíte: <strong>Předat tablet</strong> (vyberete tablet, dotazník se na něm otevře sám), <strong>Otevřít zde</strong> (tento počítač se zamkne na dotazníku, odemkne ho heslo) nebo <strong>QR pro telefon</strong>.
          {" "}Demo relace patří syntetickému pacientovi S900, nikomu skutečnému.
        </p>
      </Card>

      <PatientSearch open={searchOpen} onClose={() => { setSearchOpen(false); setHandover(null); }} title="Dotazník: vyberte pacienta" actions={actions}
        below={handover && <TabletPicker patientId={handover.id} patientLabel={handover.display} questionnaire={tplId} />} />

      {session && (
        <Card title={`QR kód: ${session.patient_display}`}>
          <div className="flex flex-wrap items-center gap-8">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt={`QR kód dotazníku pro ${session.patient_display}`} width={260} height={260} className={`rounded-lg border border-line ${status !== "waiting" ? "opacity-30" : ""}`} />
            <div className="flex min-w-60 flex-1 flex-col gap-3">
              <p className="break-all font-mono text-sm text-muted">{typeof window !== "undefined" ? window.location.origin : ""}{session.url}</p>
              {status === "waiting" && (
                <p role="status" className="flex items-center gap-2 text-lg font-semibold text-primary">
                  <span className="inline-block size-2.5 animate-pulse rounded-full bg-primary" />
                  {session.sim ? "Demo relace platí bez omezení." : "Čekám na odpovědi pacienta…"}{mmss && ` (platí ještě ${mmss})`}
                </p>
              )}
              {status === "filled" && <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-lg font-semibold text-emerald-800">Pacient odeslal odpovědi, jsou v záznamu.</p>}
              {status === "expired" && <p role="status" className="rounded-lg bg-amber-50 px-4 py-3 text-lg font-semibold text-amber-900">Platnost QR kódu vypršela, vytvořte nový.</p>}
              <p className="text-sm text-muted">QR je jednorázový a po odeslání přestane platit.</p>
            </div>
          </div>
        </Card>
      )}

      <SubmissionsFeed title="Naposledy odeslané dotazníky" />
    </div>
  );
}

export default function KioskPage() {
  return <Suspense fallback={null}><Kiosk /></Suspense>;
}
