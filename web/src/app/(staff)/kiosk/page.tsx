"use client";

// Dotazník pro pacienta (issues #40, #33): sestra buď předá zamčený tablet pacientovi, nebo ukáže QR pro jeho telefon.
// Odeslané dotazníky se objeví v přehledu níže a v Přehledu lékaře.
import QRCode from "qrcode";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Button, Card, ErrorBox } from "@/components/ui";
import { SubmissionsFeed } from "@/components/submissions";
import { TabletPicker } from "@/components/tablet-picker";
import { ApiError, api, postJson } from "@/lib/api";
import { getDevice } from "@/lib/device";
import { QUEUE_EVENT, flushQueue, pendingCount } from "@/lib/offline-queue";
import type { PatientRow } from "@/lib/types";

type Session = { token: string; url: string; expires_at: string | null; patient_display: string; sim: boolean };
type Status = "waiting" | "filled" | "expired";
type Intake = {
  status: "existing" | "created"; patient_id: string; display: string; source: string; stored: string;
  masked: { initials: string; birth_year: number; sex: string; insurer: string | null }; exchange: string; conflicts: string[];
};
const INTAKE_ERR: Record<string, string> = {
  invalid_rc: "Rodné číslo nemá platný tvar.", not_in_nis: "Pacient není v nemocničním systému nalezen.",
  manual_review_needed: "Údaje se částečně shodují s více záznamy, rozhodne lékař.",
};

function Kiosk() {
  const router = useRouter();
  const done = useSearchParams().get("hotovo") === "1";
  const [patients, setPatients] = useState<PatientRow[]>([]);
  const [pid, setPid] = useState("");
  const [rc, setRc] = useState("");
  const [intake, setIntake] = useState<Intake | null>(null);
  const [intakeErr, setIntakeErr] = useState<string | null>(null);
  const [extra, setExtra] = useState<{ id: string; display: string }[]>([]); // pacienti založení z NIS, které seznam ještě nezná
  const [session, setSession] = useState<Session | null>(null);
  const [qr, setQr] = useState("");
  const [status, setStatus] = useState<Status>("waiting");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [now, setNow] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const [queued, setQueued] = useState(0);
  const [role, setRole] = useState<string | null>(null);

  // odpovědi uložené v tabletu při výpadku spojení se dosílají i odtud (tablet se vrátil k sestře)
  useEffect(() => {
    const sync = () => setQueued(pendingCount());
    const flush = () => { sync(); flushQueue().then(sync).catch(() => {}); };
    flush();
    const t = setInterval(flush, 15_000);
    window.addEventListener("online", flush);
    window.addEventListener(QUEUE_EVENT, sync);
    fetch("/api/auth/me", { cache: "no-store" }).then((r) => r.json()).then((m) => setRole(m.role ?? null)).catch(() => {});
    return () => { clearInterval(t); window.removeEventListener("online", flush); window.removeEventListener(QUEUE_EVENT, sync); };
  }, []);

  useEffect(() => {
    api<PatientRow[]>("/patients").then((p) => { setPatients(p); setPid((cur) => cur || p[0]?.id || ""); }).catch(() => setPatients([]));
  }, []);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  async function fetchFromNis() {
    setBusy(true); setIntakeErr(null); setIntake(null);
    try {
      const r = await postJson<Intake>("/patients", { rc });
      setIntake(r); setPid(r.patient_id); setSession(null); setRc("");
      if (!patients.some((p) => p.id === r.patient_id)) setExtra((e) => [...e.filter((x) => x.id !== r.patient_id), { id: r.patient_id, display: r.display }]);
    } catch (e) {
      const code = e instanceof ApiError ? e.message : "";
      setIntakeErr(INTAKE_ERR[code] ?? "Načtení z NIS se nepodařilo.");
    }
    setBusy(false);
  }

  const create = useCallback(async (mode: "tablet" | "qr" | "demo" | "demo-tablet") => {
    setBusy(true); setErr(null); setStatus("waiting");
    let s: Session;
    if (mode === "demo" || mode === "demo-tablet") {
      s = { token: "demo", url: "/dotaznik/demo", expires_at: null, patient_display: "Demo relace pro porotu (pacient S900)", sim: true };
    } else {
      try {
        const b = await postJson<{ token: string; url: string; expires_at: string; patient_display?: string }>("/kiosk/sessions", { patient_id: pid, questionnaire: "ess", device: getDevice() || undefined });
        s = { token: b.token, url: b.url, expires_at: b.expires_at ?? null, patient_display: b.patient_display ?? pid, sim: false };
      } catch (e) {
        // bez relace by se odpovědi zapsaly k jinému (demo) pacientovi, proto raději chyba
        setErr(`Relaci dotazníku se nepodařilo vytvořit (${e instanceof Error ? e.message : "backend neodpovídá"}). Zkontrolujte spojení s Pi, nebo pro ukázku použijte Demo.`);
        setBusy(false); return;
      }
    }
    if (mode === "tablet" || mode === "demo-tablet") { setBusy(false); setSession(null); router.push(`${s.url}?predani=1`); return; }
    setQr(await QRCode.toDataURL(`${window.location.origin}${s.url}`, { margin: 1, width: 560, color: { dark: "#1d3a6b", light: "#FFFFFF" } }));
    setSession(s); setBusy(false);
  }, [pid, router]);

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
  const device = typeof window !== "undefined" ? getDevice() : "";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[1.85rem] font-bold">Dotazník pro pacienta</h1>
        <p className="max-w-3xl text-muted">Vyberte pacienta. Buď mu předáte zamčený tablet, nebo ukážete QR kód pro jeho telefon. Odpovědi (ESS, výška, váha) se zapíšou přímo do záznamu a lékař je uvidí v přehledu.</p>
      </div>
      {done && <p role="status" className="rounded-lg bg-emerald-50 p-3 font-medium text-emerald-800">Tablet je zpátky u personálu. Pacientova odpověď je v přehledu níže.</p>}
      <ErrorBox error={err} />
      {queued > 0 && <p role="status" data-testid="kiosk-queue" className="rounded-lg bg-amber-50 p-3 font-medium text-amber-900">V tomto tabletu čeká {queued === 1 ? "1 dotazník" : queued < 5 ? `${queued} dotazníky` : `${queued} dotazníků`} na odeslání (byl výpadek spojení). Odešlou se samy, jakmile bude spojení se serverem.</p>}

      <Card title="Pacient podle rodného čísla (z NIS)">
        <p className="mb-3 text-muted">Zadejte RČ a systém načte pacienta z aktivního nemocničního systému. Existujícího najde, nového založí. Jméno se v aplikaci nezobrazuje, jen iniciály a rok narození.</p>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm font-medium">Rodné číslo
            <input value={rc} onChange={(e) => setRc(e.target.value)} inputMode="numeric" autoComplete="off" placeholder="např. 751120/1000"
              className="min-h-12 w-56 rounded-lg border border-line bg-white px-3 text-base font-normal" />
          </label>
          <Button disabled={busy || rc.replace(/\D/g, "").length < 9} onClick={fetchFromNis}>Načíst z NIS</Button>
        </div>
        {intakeErr && <p role="alert" className="mt-3 text-red-800">{intakeErr}</p>}
        {intake && (
          <div role="status" className="mt-3 rounded-lg border border-line bg-surface p-3">
            <p className="font-semibold">
              {intake.status === "created" ? "Nový pacient založen: " : "Pacient už je evidován: "}{intake.display}
            </p>
            <p className="text-sm text-muted">
              {intake.masked.initials}, nar. {intake.masked.birth_year}{intake.masked.insurer ? `, pojišťovna ${intake.masked.insurer}` : ""}, zdroj {intake.source === "nis-a" ? "NIS-A (HL7 v2)" : "NIS-B (FHIR)"}
              {intake.stored === "outbox" && " · zápis do FHIR čeká na spojení"}
            </p>
            {intake.conflicts.length > 0 && <p className="mt-1 text-sm text-amber-900">Rozdíl proti záznamu: {intake.conflicts.join("; ")}</p>}
            <details className="mt-2 text-sm">
              <summary className="cursor-pointer text-muted">Ukázat výměnu s NIS</summary>
              <pre tabIndex={0} aria-label="Výměna s NIS" className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words font-mono text-xs">{intake.exchange}</pre>
            </details>
          </div>
        )}
      </Card>

      <Card title="Nový dotazník">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm font-medium">Pacient
            <select value={pid} onChange={(e) => { setPid(e.target.value); setSession(null); }} className="min-h-12 min-w-64 rounded-lg border border-line bg-white px-3 text-base font-normal">
              {extra.filter((x) => !patients.some((p) => p.id === x.id)).map((x) => <option key={x.id} value={x.id}>{x.display}</option>)}
              {patients.map((p) => <option key={p.id} value={p.id}>{p.display}</option>)}
              {patients.length === 0 && <option value="">Načítám…</option>}
            </select>
          </label>
          <Button disabled={busy || !pid} onClick={() => create("tablet")}>Předat tablet pacientovi</Button>
          <Button variant="secondary" disabled={busy || !pid} onClick={() => create("qr")}>QR kód pro telefon</Button>
          <Button variant="ghost" disabled={busy} onClick={() => create("demo-tablet")}>Demo tablet</Button>
          <Button variant="ghost" disabled={busy} onClick={() => create("demo")}>Demo QR</Button>
        </div>
        <p className="mt-3 text-sm text-muted">
          Tablet se po předání zamkne na dotazníku, pacient se nedostane jinam. Sestra ho odemkne svým heslem.
          {device ? <> Toto zařízení: <strong>{device}</strong>.</> : role === "doctor" ? <> Zařízení nemá název, můžete ho pojmenovat v <Link href="/nastaveni" className="text-primary underline">Nastavení</Link>.</> : <> Zařízení nemá název, pojmenovat ho může lékař v Nastavení.</>}
          {" "}Demo relace patří syntetickému pacientovi S900, nikomu skutečnému.
        </p>
      </Card>

      <TabletPicker patientId={pid} patientLabel={[...extra, ...patients].find((p) => p.id === pid)?.display ?? ""} />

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
