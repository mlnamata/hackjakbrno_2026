"use client";

// Vydání mobilní aplikace pacientovi (#68): QR kód a odkaz k naskenování při kontrole nebo k vytištění.
// Jeden pacient = jeden platný odkaz; „Vydat nový odkaz“ (ztracený telefon) ten starý okamžitě zneplatní.
// Porota (demo) dostane ukázkový odkaz demo-Sxxx, skutečné odkazy vydávat nesmí.
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { Button, Card } from "@/components/ui";
import { ApiError, api, postJson } from "@/lib/api";

type Link = { token: string; url: string; created_at: string | null; demo?: boolean };

function Sheet({ patientId, display, onClose }: { patientId: string; display: string; onClose: () => void }) {
  const [link, setLink] = useState<Link | null>(null);
  const [qr, setQr] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const full = link ? `${window.location.origin}${link.url}` : "";

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", esc);
    api<Link>(`/patients/${patientId}/app`).then(setLink).catch((e) => {
      if (e instanceof ApiError && e.status === 403) setLink({ token: `demo-${patientId}`, url: `/aplikace/demo-${patientId}`, created_at: null, demo: true });
      else setErr("Odkaz se nepodařilo vydat, zkontrolujte spojení.");
    });
    return () => window.removeEventListener("keydown", esc);
  }, [patientId, onClose]);
  useEffect(() => {
    if (full) QRCode.toDataURL(full, { margin: 1, width: 520, color: { dark: "#0e1a33", light: "#ffffff" } }).then(setQr);
  }, [full]);

  async function rotate() {
    setConfirm(false); setErr(null);
    try { setLink(await postJson<Link>(`/patients/${patientId}/app/rotate`, {})); } catch { setErr("Nový odkaz se nepodařilo vydat."); }
  }

  function print() {
    const w = window.open("", "_blank", "width=700,height=900");
    if (!w) return;
    w.document.write(`<!doctype html><html lang="cs"><head><meta charset="utf-8"><title>SomnoFlow: aplikace pro pacienta</title>
<style>body{font-family:system-ui,sans-serif;color:#0e1a33;margin:40px;max-width:560px}h1{font-size:26px}img{width:300px;height:300px}
ol{font-size:17px;line-height:1.5}p{font-size:16px}.u{font-family:monospace;font-size:13px;word-break:break-all;color:#52607a}</style></head><body>
<h1>Vaše aplikace spánkové ambulance</h1><p>Uvidíte v ní, jak používáte přístroj, své hodnoty a zprávy z ambulance. Můžete také požádat o nové pomůcky.</p>
<img src="${qr}" alt="QR kód aplikace"><ol><li>Namiřte fotoaparát telefonu na QR kód a otevřete odkaz.</li>
<li>iPhone: tlačítko Sdílet → <b>Přidat na plochu</b>. Android: nabídka ⋮ → <b>Přidat na plochu</b> / <b>Instalovat aplikaci</b>.</li>
<li>Aplikaci pak otevírejte ikonou SomnoFlow na ploše. Nic dalšího nevyplňujete, přihlášení není potřeba.</li></ol>
<p>Odkaz je jen pro vás, nikomu ho nedávejte. Při ztrátě telefonu zavolejte ambulanci, odkaz zneplatníme.</p>
<p class="u">${full}</p><p>Označení: ${display.split(" · ")[0]}</p></body></html>`);
    w.document.close(); w.focus(); setTimeout(() => w.print(), 300);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-3 sm:p-8" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby="pa-title" data-testid="patient-app-sheet" className="w-full max-w-xl rounded-lg bg-white p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="pa-title" className="text-[1.15rem] font-semibold">Aplikace pro pacienta</h2>
            <p className="text-[0.92rem] text-muted">{display}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Zavřít" className="inline-flex size-10 items-center justify-center rounded-md hover:bg-surface"><X className="size-5" /></button>
        </div>
        {err && <p role="alert" className="mt-3 font-medium text-bad">{err}</p>}
        {link && (
          <div className="mt-4 flex flex-col items-center gap-3 text-center">
            {/* eslint-disable-next-line @next/next/no-img-element -- QR je data URL, next/image nic neoptimalizuje */}
            {qr ? <img src={qr} alt={`QR kód aplikace pro ${display}`} width={260} height={260} className="rounded-lg border border-line" /> : <div className="size-[260px]" />}
            <p className="text-[1rem]">Ať pacient naskenuje QR kód fotoaparátem telefonu a pak dá <strong>Přidat na plochu</strong>. Přihlašovat se nemusí.</p>
            {link.demo && <p className="rounded-md bg-primary-soft px-3 py-2 text-[0.9rem]">Demo: ukázkový odkaz se syntetickými daty.</p>}
            <p className="w-full break-all rounded-md bg-surface px-3 py-2 font-mono text-[0.8rem] text-muted" data-testid="patient-app-url">{full}</p>
            <div className="flex flex-wrap justify-center gap-2">
              <Button onClick={print}>Vytisknout pro pacienta</Button>
              <Button variant="secondary" onClick={() => navigator.clipboard?.writeText(full).then(() => setCopied(true))}>{copied ? "Zkopírováno" : "Kopírovat odkaz"}</Button>
              {!link.demo && <Button variant="ghost" onClick={() => setConfirm(true)}>Vydat nový odkaz</Button>}
            </div>
            {link.created_at && <p className="text-[0.82rem] text-muted">Odkaz platí od {new Date(link.created_at).toLocaleDateString("cs-CZ")}.</p>}
            {confirm && (
              <div role="alertdialog" aria-label="Vydat nový odkaz" className="w-full rounded-md border border-warn/40 bg-warn-soft p-3 text-left">
                <p className="text-[0.95rem]">Dosavadní odkaz okamžitě přestane platit (např. ztracený telefon). Pacient musí naskenovat nový QR kód.</p>
                <div className="mt-2 flex gap-2"><Button variant="danger" onClick={rotate}>Ano, vydat nový</Button><Button variant="ghost" onClick={() => setConfirm(false)}>Zpět</Button></div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function PatientAppCard({ patientId, display }: { patientId: string; display: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Card title="Mobilní aplikace pacienta" description="hodnoty, upozornění, žádost o pomůcky">
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => setOpen(true)}>Zobrazit QR kód pro pacienta</Button>
        <span className="text-[0.92rem] text-muted">Pacient ho naskenuje telefonem a aplikaci si přidá na plochu.</span>
      </div>
      {open && <Sheet patientId={patientId} display={display} onClose={() => setOpen(false)} />}
    </Card>
  );
}
