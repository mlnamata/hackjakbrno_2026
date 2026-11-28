"use client";

// Poradce při úniku z masky (docs/16 A7): když únik z masky přesahuje cíl, pacient dostane jednoduché tipy
// a může jedním tlačítkem požádat sestru o konzultaci typu a velikosti masky. Tipy jsou obecné (bez léčebných rad).
import { useState } from "react";
import { ReadAloud } from "@/components/read-aloud";

const TIPS = [
  "Nasaďte masku vleže a nechte přístroj běžet, pak teprve upravte pásky. Maska se při tlaku mírně nadzvedne, to je normální.",
  "Pásky utahujte jen lehce. Příliš utažená maska netěsní, polštářek se přitom zdeformuje.",
  "Polštářek masky myjte denně vlažnou vodou s jemným mýdlem a nechte oschnout. Mastná kůže znamená horší těsnění.",
  "Maska se po čase opotřebuje. Pokud je polštářek měkký, popraskaný nebo zežloutlý, požádejte o výměnu.",
  "Změna váhy, vousy nebo nová zubní náhrada mohou změnit, jak maska sedí.",
];

export function LeakAdvisor({ token, leak, max }: { token: string; leak: number | null | undefined; max: number }) {
  const [state, setState] = useState<"idle" | "busy" | "sent" | "error">("idle");
  if (leak == null || leak <= max) return null;
  async function ask() {
    setState("busy");
    try {
      const r = await fetch(`/api/v1/patient-app/${encodeURIComponent(token)}/component-requests`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ components: ["maska"], note: "Konzultace typu a velikosti masky (vysoký únik)" }) });
      setState(r.ok ? "sent" : "error");
    } catch { setState("error"); }
  }
  return (
    <section className="rounded-2xl border-2 border-amber-200 bg-warn-soft p-4" data-testid="leak-advisor" aria-labelledby="leak-h">
      <h2 id="leak-h" className="text-lg font-bold text-amber-900">Maska vám uniká</h2>
      <p className="mt-1 text-[17px] text-amber-900">Únik je {leak.toLocaleString("cs-CZ", { maximumFractionDigits: 1 })} l/min, cíl je do {max}. Zkuste tyto věci:</p>
      <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[17px] leading-snug text-amber-900">{TIPS.map((t) => <li key={t}>{t}</li>)}</ul>
      <div className="mt-3 flex flex-wrap gap-2">
        <ReadAloud text={`Maska vám uniká. ${TIPS.join(" ")}`} className="!min-h-12 text-lg" />
        <button type="button" onClick={ask} disabled={state === "busy" || state === "sent"} data-testid="leak-consult"
          className="h-12 rounded-xl bg-amber-900 px-5 text-base font-semibold text-white disabled:opacity-60">
          {state === "sent" ? "Žádost odeslána" : "Požádat o konzultaci masky"}
        </button>
      </div>
      {state === "sent" && <p role="status" className="mt-2 text-[17px] font-semibold text-amber-900">Sestra se vám ozve, až bude připraveno.</p>}
      {state === "error" && <p role="alert" className="mt-2 text-[17px] font-semibold text-red-800">Žádost se nepodařilo odeslat, zkuste to prosím znovu.</p>}
    </section>
  );
}
