"use client";

import QRCode from "qrcode";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ThemeToggle } from "@/components/theme-toggle";

const STEPS = [
  ["1", "Vyplňte dotazník spavosti", "Jako pacient na telefonu nebo tabletu, asi minuta. Skóre ESS a BMI se spočítají samy."],
  ["2", "Podívejte se do kliniky", "Vstupte jako lékař: odpovědi z telefonů jsou v přehledu, vedle nich varování a počítadlo ušetřeného času."],
  ["3", "Nahrajte report z diagnostiky", "Soubor z Noxu se přiřadí pacientovi a upozorní na nesoulad v datech. Z něj vznikne zpráva s celou tabulkou."],
  ["4", "Pošlete zprávu do nemocničního systému", "Stejná zpráva do NIS-A (HL7 v2) a NIS-B (FHIR). Výměna systému = výměna jednoho konektoru."],
];

export function DemoLanding() {
  const router = useRouter();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [qr, setQr] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/auth/demo", { cache: "no-store" }).then((r) => r.json()).then((j) => setEnabled(Boolean(j.enabled))).catch(() => setEnabled(false));
    QRCode.toDataURL(`${window.location.origin}/dotaznik`, { margin: 1, width: 520, color: { dark: "#1e3a5f", light: "#FFFFFF" } }).then(setQr).catch(() => setQr(""));
  }, []);

  async function enter() {
    setBusy(true); setError(null);
    try {
      const r = await fetch("/api/auth/demo", { method: "POST" });
      if (r.ok) { router.push("/"); return; }
      setError("Demo vstup je vypnutý.");
    } catch { setError("Server neodpovídá."); }
    setBusy(false);
  }

  const btn = "inline-flex min-h-14 items-center justify-center rounded-lg px-6 text-lg font-semibold";
  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col gap-8 px-5 py-10 text-foreground">
      <header className="relative">
        <ThemeToggle className="absolute right-0 top-0" />
        <p className="text-sm font-semibold uppercase tracking-wide text-primary">Hack jak Brno 2026 · výzva 3 · pro porotu</p>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight md:text-5xl">SomnoFlow</h1>
        <p className="mt-3 max-w-2xl text-xl text-muted">Digitální spánkové centrum. Jeden datový tok od dotazníku přes diagnostiku a PAP terapii po zprávu do nemocničního systému. Vše níže si můžete sami vyzkoušet, běží to na syntetických datech.</p>
      </header>

      <section className="grid gap-5 md:grid-cols-[1fr_auto]" aria-label="Začněte zde">
        <div className="flex flex-col gap-4 rounded-lg border border-line bg-white p-6">
          <h2 className="text-2xl font-semibold">Jak to vyzkoušet</h2>
          <ol className="flex flex-col gap-3">
            {STEPS.map(([n, t, d]) => (
              <li key={n} className="flex gap-4">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-lg font-semibold text-white" aria-hidden="true">{n}</span>
                <div><p className="text-lg font-semibold">{t}</p><p className="text-muted">{d}</p></div>
              </li>
            ))}
          </ol>
          <div className="mt-2 flex flex-wrap gap-3">
            <Link href="/dotaznik" className={`${btn} bg-primary text-white hover:opacity-85`}>Jsem pacient: vyplnit dotazník</Link>
            <button type="button" disabled={busy || enabled === false} onClick={enter} className={`${btn} border-2 border-primary bg-white text-primary hover:bg-primary-soft disabled:opacity-40`}>
              {busy ? "Vstupuji…" : "Jsem lékař: vstoupit do kliniky"}
            </button>
            <Link href="/aplikace/demo-S011" className={`${btn} text-primary underline-offset-4 hover:underline`}>Aplikace pacienta</Link>
          </div>
          {enabled === false && <p role="status" className="text-amber-800">Vstup do kliniky je teď vypnutý (DEMO_MODE). Dotazník pacienta funguje.</p>}
          {error && <p role="alert" className="text-red-700">{error}</p>}
        </div>

        <aside className="flex flex-col items-center gap-2 rounded-lg border border-line bg-white p-6 text-center">
          <h2 className="text-lg font-semibold">Dotazník na telefonu</h2>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {qr ? <img src={qr} alt="QR kód dotazníku pro pacienta" width={220} height={220} className="rounded-lg" /> : <div className="size-[220px]" />}
          <p className="max-w-[16rem] text-sm text-muted">Naskenujte telefonem. Odpovědi se objeví v klinice ve „Nové dotazníky“.</p>
        </aside>
      </section>

      <section className="rounded-lg border border-line bg-white p-6">
        <h2 className="text-xl font-semibold">Soubory k nahrání v kroku 3</h2>
        <p className="mt-1 text-muted">Syntetické podklady, žádní skuteční pacienti. V klinice je nahrajte v části Import.</p>
        <ul className="mt-3 grid gap-2 md:grid-cols-2">
          {[["nox_S001_pg.json", "Nox: polygrafie S001 (tabulka respiračních událostí)"], ["nox_S001_psg.json", "Nox: PSG titrace S001 (nesoulad TST ≠ součet stadií)"], ["prismats_S002_noci.csv", "prismaCLOUD: noční data S002"], ["airview_S011_compliance.csv", "AirView: adherence S011"]].map(([f, d]) => (
            <li key={f}><a href={`/demo-soubory/${f}`} download className="flex min-h-14 flex-col justify-center rounded-lg border border-line px-4 py-2 hover:bg-primary-soft"><span className="font-semibold text-primary">{f}</span><span className="text-sm text-muted">{d}</span></a></li>
          ))}
        </ul>
      </section>

      <p className="text-sm text-muted">Demo má omezená práva: neukládá žádné osobní údaje, nelze měnit nastavení systému ani zadávat telefony a rozesílat SMS. Vše je syntetické, pacienti jsou pseudonymy.</p>
    </main>
  );
}
