"use client";

// Kiosk pro sestru (issue #40): vybrat pacienta → QR kód pro tablet/telefon → sledovat, zda pacient odeslal odpovědi.
import QRCode from "qrcode";
import { useCallback, useEffect, useRef, useState } from "react";
import { Card } from "@/components/ui";
import { loadPatients, type PatientRow } from "@/lib/patients";

type Session = { token: string; url: string; expires_at: string | null; patient_display: string; sim: boolean };
type Status = "waiting" | "filled" | "expired";

export default function KioskPage() {
  const [patients, setPatients] = useState<PatientRow[]>([]);
  const [pid, setPid] = useState("S001");
  const [session, setSession] = useState<Session | null>(null);
  const [qr, setQr] = useState<string>("");
  const [status, setStatus] = useState<Status>("waiting");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [now, setNow] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => { loadPatients().then((r) => setPatients(r.patients)); }, []);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  const create = useCallback(async (demo = false) => {
    setBusy(true); setErr(null); setStatus("waiting");
    let s: Session | null = null;
    if (!demo) {
      try {
        const r = await fetch("/api/v1/kiosk/sessions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ patient_id: pid, questionnaire: "ess" }) });
        if (r.ok) { const b = await r.json(); s = { token: b.token, url: b.url, expires_at: b.expires_at ?? null, patient_display: b.patient_display ?? pid, sim: false }; }
      } catch { /* demo token */ }
    }
    if (!s) s = { token: "demo", url: "/dotaznik/demo", expires_at: null, patient_display: demo ? "Demo relace pro porotu" : `${pid} (simulace, backend neodpovídá)`, sim: true };
    setQr(await QRCode.toDataURL(`${window.location.origin}${s.url}`, { margin: 1, width: 560, color: { dark: "#0B3A40", light: "#FFFFFF" } }));
    setSession(s); setBusy(false);
  }, [pid]);

  // sledování: použitý token = backend vrátí 410 → odpovědi dorazily
  useEffect(() => {
    if (timer.current) clearInterval(timer.current);
    if (!session || session.sim) return;
    timer.current = setInterval(async () => {
      try {
        const r = await fetch(`/api/v1/kiosk/sessions/${session.token}`, { cache: "no-store" });
        if (r.status === 410) {
          const expired = session.expires_at && new Date(session.expires_at).getTime() < Date.now();
          setStatus(expired ? "expired" : "filled");
        }
      } catch { /* zkusíme znovu */ }
    }, 3000);
    return () => { if (timer.current) clearInterval(timer.current); };
  }, [session]);

  const left = session?.expires_at && now ? Math.max(0, Math.floor((new Date(session.expires_at).getTime() - now) / 1000)) : null;
  const mmss = left === null ? "" : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;

  return (
    <main className="flex flex-col gap-5 p-5 md:p-9">
      <header>
        <h1 className="text-[28px] font-bold tracking-tight">QR kiosk pro pacienta</h1>
        <p className="mt-1 max-w-3xl text-[15px] text-[#4B6468]">Vyberte pacienta, ukažte mu QR kód. Dotazník ESS a výšku s váhou vyplní na tabletu nebo telefonu, odpovědi půjdou přímo do záznamu.</p>
      </header>

      <Card>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            Pacient
            <select value={pid} onChange={(e) => { setPid(e.target.value); setSession(null); }} className="h-11 min-w-64 rounded-xl border border-[#D3E0E1] bg-white px-3 text-[15px] font-normal">
              {(patients.length ? patients : [{ id: "S001", display: "S001 · žena · 72 let" } as PatientRow]).map((p) => <option key={p.id} value={p.id}>{p.display}</option>)}
            </select>
          </label>
          <button type="button" disabled={busy} onClick={() => create(false)} className="h-11 rounded-xl bg-[#0E7C86] px-5 text-sm font-semibold text-white hover:bg-[#0A5B63] disabled:opacity-50">Vytvořit QR kód</button>
          <button type="button" disabled={busy} onClick={() => create(true)} className="h-11 rounded-xl border border-[#0B3A40] px-5 text-sm font-semibold text-[#0B3A40] hover:bg-[#F2F6F6] disabled:opacity-50">Demo QR pro porotu</button>
        </div>
        {err && <p role="alert" className="mt-3 text-sm text-[#9B1C12]">{err}</p>}
      </Card>

      {session && (
        <Card>
          <div className="flex flex-wrap items-center gap-8">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt={`QR kód dotazníku pro ${session.patient_display}`} width={280} height={280} className={`rounded-2xl border border-[#DCE7E8] ${status !== "waiting" ? "opacity-30" : ""}`} />
            <div className="flex min-w-60 flex-1 flex-col gap-3">
              <h2 className="text-xl font-bold">{session.patient_display}</h2>
              <p className="break-all font-mono text-sm text-[#4B6468]">{typeof window !== "undefined" ? window.location.origin : ""}{session.url}</p>
              {status === "waiting" && (
                <p role="status" className="flex items-center gap-2 text-[17px] font-semibold text-[#0A5B63]">
                  <span className="inline-block size-2.5 animate-pulse rounded-full bg-[#0E7C86]" />
                  {session.sim ? "Demo relace platí bez omezení." : "Čekám na odpovědi pacienta…"}{mmss && ` (platí ještě ${mmss})`}
                </p>
              )}
              {status === "filled" && <p role="status" className="rounded-xl bg-[#E4F3EA] px-4 py-3 text-[17px] font-semibold text-[#1B6B3A]">Pacient odeslal odpovědi, jsou v záznamu.</p>}
              {status === "expired" && <p role="status" className="rounded-xl bg-[#FFF3DC] px-4 py-3 text-[17px] font-semibold text-[#6B3F00]">Platnost QR kódu vypršela, vytvořte nový.</p>}
              <p className="text-xs text-[#4B6468]">QR je jednorázový a po odeslání přestane platit.</p>
            </div>
          </div>
        </Card>
      )}
    </main>
  );
}
