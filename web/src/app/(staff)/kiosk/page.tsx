"use client";

// Dotazník pro pacienta (issues #40, #33): sestra buď předá zamčený tablet pacientovi, nebo ukáže QR pro jeho telefon.
// Odeslané dotazníky se objeví v přehledu níže a v Přehledu lékaře.
import QRCode from "qrcode";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Button, Card, ErrorBox } from "@/components/ui";
import { SubmissionsFeed } from "@/components/submissions";
import { api, postJson } from "@/lib/api";
import { getDevice } from "@/lib/device";
import type { PatientRow } from "@/lib/types";

type Session = { token: string; url: string; expires_at: string | null; patient_display: string; sim: boolean };
type Status = "waiting" | "filled" | "expired";

function Kiosk() {
  const router = useRouter();
  const done = useSearchParams().get("hotovo") === "1";
  const [patients, setPatients] = useState<PatientRow[]>([]);
  const [pid, setPid] = useState("");
  const [session, setSession] = useState<Session | null>(null);
  const [qr, setQr] = useState("");
  const [status, setStatus] = useState<Status>("waiting");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [now, setNow] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    api<PatientRow[]>("/patients").then((p) => { setPatients(p); setPid((cur) => cur || p[0]?.id || ""); }).catch(() => setPatients([]));
  }, []);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  const create = useCallback(async (mode: "tablet" | "qr" | "demo") => {
    setBusy(true); setErr(null); setStatus("waiting");
    let s: Session | null = null;
    if (mode !== "demo") {
      try {
        const b = await postJson<{ token: string; url: string; expires_at: string; patient_display?: string }>("/kiosk/sessions", { patient_id: pid, questionnaire: "ess", device: getDevice() || undefined });
        s = { token: b.token, url: b.url, expires_at: b.expires_at ?? null, patient_display: b.patient_display ?? pid, sim: false };
      } catch { /* demo token */ }
    }
    if (!s) s = { token: "demo", url: "/dotaznik/demo", expires_at: null, patient_display: mode === "demo" ? "Demo relace pro porotu" : `${pid} (simulace, backend neodpovídá)`, sim: true };
    if (mode === "tablet") { setBusy(false); router.push(`${s.url}?predani=1`); return; }
    setQr(await QRCode.toDataURL(`${window.location.origin}${s.url}`, { margin: 1, width: 560, color: { dark: "#1e3a5f", light: "#FFFFFF" } }));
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
        <h1 className="text-3xl font-semibold">Dotazník pro pacienta</h1>
        <p className="max-w-3xl text-muted">Vyberte pacienta. Buď mu předáte zamčený tablet, nebo ukážete QR kód pro jeho telefon. Odpovědi (ESS, výška, váha) se zapíšou přímo do záznamu a lékař je uvidí v přehledu.</p>
      </div>
      {done && <p role="status" className="rounded-xl bg-emerald-50 p-3 font-medium text-emerald-800">Tablet je zpátky u personálu. Pacientova odpověď je v přehledu níže.</p>}
      <ErrorBox error={err} />

      <Card title="Nový dotazník">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm font-medium">Pacient
            <select value={pid} onChange={(e) => { setPid(e.target.value); setSession(null); }} className="min-h-12 min-w-64 rounded-xl border border-line bg-white px-3 text-base font-normal">
              {patients.map((p) => <option key={p.id} value={p.id}>{p.display}</option>)}
              {patients.length === 0 && <option value="">Načítám…</option>}
            </select>
          </label>
          <Button disabled={busy || !pid} onClick={() => create("tablet")}>Předat tablet pacientovi</Button>
          <Button variant="secondary" disabled={busy || !pid} onClick={() => create("qr")}>QR kód pro telefon</Button>
          <Button variant="ghost" disabled={busy} onClick={() => create("demo")}>Demo QR</Button>
        </div>
        <p className="mt-3 text-sm text-muted">
          Tablet se po předání zamkne na dotazníku, pacient se nedostane jinam. Sestra ho odemkne svým heslem.
          {device ? <> Toto zařízení: <strong>{device}</strong>.</> : <> Zařízení nemá název, lékař ho může pojmenovat v <Link href="/nastaveni" className="text-primary underline">Nastavení</Link>.</>}
        </p>
      </Card>

      {session && (
        <Card title={`QR kód: ${session.patient_display}`}>
          <div className="flex flex-wrap items-center gap-8">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt={`QR kód dotazníku pro ${session.patient_display}`} width={260} height={260} className={`rounded-2xl border border-line ${status !== "waiting" ? "opacity-30" : ""}`} />
            <div className="flex min-w-60 flex-1 flex-col gap-3">
              <p className="break-all font-mono text-sm text-muted">{typeof window !== "undefined" ? window.location.origin : ""}{session.url}</p>
              {status === "waiting" && (
                <p role="status" className="flex items-center gap-2 text-lg font-semibold text-primary">
                  <span className="inline-block size-2.5 animate-pulse rounded-full bg-primary" />
                  {session.sim ? "Demo relace platí bez omezení." : "Čekám na odpovědi pacienta…"}{mmss && ` (platí ještě ${mmss})`}
                </p>
              )}
              {status === "filled" && <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-lg font-semibold text-emerald-800">Pacient odeslal odpovědi, jsou v záznamu.</p>}
              {status === "expired" && <p role="status" className="rounded-xl bg-amber-50 px-4 py-3 text-lg font-semibold text-amber-900">Platnost QR kódu vypršela, vytvořte nový.</p>}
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
