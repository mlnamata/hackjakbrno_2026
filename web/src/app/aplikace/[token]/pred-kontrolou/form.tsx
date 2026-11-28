"use client";

// Dotazník před kontrolou (issue #52): ESS, potíže s léčbou, komponenty, které pacient skutečně potřebuje.
// Odpovědi předvyplní zprávu z kontroly. Jazyk pro laiky, velké písmo, jednoduché ovládání.
import Link from "next/link";
import { useEffect, useState } from "react";
import { ESS_ANSWERS, ESS_ITEMS } from "@/lib/ess";

type State = {
  patient_display: string; visit_date: string | null; due: boolean; already_submitted: boolean;
  problems: { code: string; label: string }[];
  components: { code: string; label: string; entitled_now: boolean; due: string | null }[];
};

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("cs-CZ", { day: "numeric", month: "long", year: "numeric" }) : "");

export function PrecheckForm({ token }: { token: string }) {
  const [st, setSt] = useState<State | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [problems, setProblems] = useState<Set<string>>(new Set());
  const [comps, setComps] = useState<Set<string>>(new Set());
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ ess_total: number; components: string[] } | null>(null);

  useEffect(() => {
    fetch(`/api/v1/patient-app/${encodeURIComponent(token)}/precheck`, { cache: "no-store" })
      .then(async (r) => { if (r.ok) setSt(await r.json()); else setError("Odkaz není platný. Požádejte ambulanci o nový."); })
      .catch(() => setError("Spojení se serverem se nezdařilo. Zkuste to prosím později."));
  }, [token]);

  const toggle = (set: Set<string>, code: string, fn: (s: Set<string>) => void) => {
    const n = new Set(set);
    if (n.has(code)) n.delete(code); else n.add(code);
    fn(n);
  };
  const complete = ESS_ITEMS.every((i) => answers[i.linkId] !== undefined);

  async function submit() {
    setBusy(true); setError(null);
    try {
      const r = await fetch(`/api/v1/patient-app/${encodeURIComponent(token)}/precheck`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ answers, problems: [...problems], components: [...comps], note: note.trim() || undefined }),
      });
      if (r.ok) { setDone(await r.json()); return; }
      setError(r.status === 409 ? "Dotazník je k dispozici až týden před kontrolou." : "Odeslání se nepodařilo, zkuste to prosím znovu.");
    } catch { setError("Spojení se serverem se nezdařilo."); }
    setBusy(false);
  }

  const shell = "mx-auto flex min-h-screen max-w-md flex-col gap-5 bg-surface px-4 py-6 text-foreground";
  if (!st && !error) return <main className={shell}><p className="text-xl text-muted">Načítám…</p></main>;
  if (!st) return <main className={shell}><p role="alert" className="text-xl">{error}</p></main>;
  if (done) return (
    <main className={shell}>
      <div role="status" className="m-auto flex flex-col gap-3 text-center">
        <p className="text-6xl" aria-hidden="true">✓</p>
        <h1 className="text-3xl font-bold">Děkujeme</h1>
        <p className="text-xl">Dotazník jsme odeslali ambulanci. Lékař ho uvidí před kontrolou{st.visit_date ? ` ${fmt(st.visit_date)}` : ""}.</p>
        {done.components.length > 0 && <p className="text-lg text-muted">Požadované komponenty: {st.components.filter((c) => done.components.includes(c.code)).map((c) => c.label).join(", ")}.</p>}
        <Link href={`/aplikace/${token}`} className="mt-4 flex min-h-14 items-center justify-center rounded-lg bg-primary px-4 text-lg font-semibold text-white">Zpět do aplikace</Link>
      </div>
    </main>
  );
  if (!st.due) return (
    <main className={shell}>
      <h1 className="text-3xl font-bold">Dotazník před kontrolou</h1>
      <p className="text-xl">Zatím není potřeba. Zobrazí se týden před kontrolou{st.visit_date ? ` (${fmt(st.visit_date)})` : ""}.</p>
      <Link href={`/aplikace/${token}`} className="flex min-h-14 items-center justify-center rounded-lg border-2 border-primary px-4 text-lg font-semibold text-primary">Zpět do aplikace</Link>
    </main>
  );

  return (
    <main className={shell}>
      <header>
        <p className="text-sm font-semibold uppercase tracking-wide text-muted">SomnoFlow</p>
        <h1 className="mt-1 text-3xl font-bold leading-tight">Dotazník před kontrolou</h1>
        <p className="mt-1 text-lg text-muted">{st.visit_date ? `Kontrola ${fmt(st.visit_date)}. ` : ""}Zabere asi 2 minuty.</p>
      </header>
      {st.already_submitted && <p role="status" className="rounded-lg bg-amber-50 p-3 text-lg text-amber-900">Dotazník jste už odeslal(a). Můžete ho vyplnit znovu, platí poslední odpověď.</p>}
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-lg text-red-800">{error}</p>}

      <section aria-labelledby="h-ess" className="flex flex-col gap-4">
        <h2 id="h-ess" className="text-2xl font-bold">Spavost přes den</h2>
        <p className="text-lg text-muted">Jak je pravděpodobné, že byste dřímal(a) nebo usnul(a) v těchto situacích? (Nejde o únavu.)</p>
        {ESS_ITEMS.map((item, idx) => (
          <fieldset key={item.linkId} className="flex flex-col gap-2">
            <legend className="mb-1 text-xl font-semibold">{idx + 1}. {item.text}</legend>
            <div className="grid grid-cols-2 gap-2">
              {ESS_ANSWERS.map((a) => (
                <label key={a.value} className={`flex min-h-14 cursor-pointer items-center gap-2 rounded-lg border-2 px-3 text-lg ${answers[item.linkId] === a.value ? "border-primary bg-primary-soft font-semibold" : "border-line bg-white"}`}>
                  <input type="radio" name={item.linkId} value={a.value} checked={answers[item.linkId] === a.value} onChange={() => setAnswers((s) => ({ ...s, [item.linkId]: a.value }))} className="size-5" />
                  <span><strong>{a.value}</strong> <span className="text-base text-muted">{["nikdy", "slabě", "středně", "značně"][a.value]}</span></span>
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </section>

      <section aria-labelledby="h-prob" className="flex flex-col gap-3">
        <h2 id="h-prob" className="text-2xl font-bold">Potíže s léčbou</h2>
        <p className="text-lg text-muted">Označte, co vás trápí. Když nic, nechte prázdné.</p>
        {st.problems.map((p) => (
          <label key={p.code} className="flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border-2 border-line bg-white px-3 text-lg">
            <input type="checkbox" checked={problems.has(p.code)} onChange={() => toggle(problems, p.code, setProblems)} className="size-6" />{p.label}
          </label>
        ))}
        <label className="flex flex-col gap-1 text-lg font-medium">Poznámka pro lékaře (nepovinné)
          <textarea value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} rows={3} className="rounded-lg border-2 border-line bg-white p-3 text-lg font-normal" />
        </label>
      </section>

      <section aria-labelledby="h-comp" className="flex flex-col gap-3">
        <h2 id="h-comp" className="text-2xl font-bold">Co potřebujete vyměnit</h2>
        <p className="text-lg text-muted">Vyberte jen to, co skutečně potřebujete. Nárok máte na komponenty označené jako dostupné.</p>
        {st.components.map((c) => (
          <label key={c.code} className={`flex min-h-14 items-center gap-3 rounded-lg border-2 px-3 text-lg ${c.entitled_now ? "cursor-pointer border-line bg-white" : "border-line bg-surface text-muted"}`}>
            <input type="checkbox" disabled={!c.entitled_now} checked={comps.has(c.code)} onChange={() => toggle(comps, c.code, setComps)} className="size-6" />
            <span>{c.label}{!c.entitled_now && <span className="block text-base">nárok od {fmt(c.due) || "později"}</span>}</span>
          </label>
        ))}
      </section>

      <button type="button" disabled={!complete || busy} onClick={submit} className="mt-2 min-h-16 rounded-lg bg-primary text-xl font-semibold text-white disabled:opacity-40">
        {busy ? "Odesílám…" : "Odeslat ambulanci"}
      </button>
      {!complete && <p className="text-center text-lg text-muted">Odpovězte prosím na všech 8 situací.</p>}
    </main>
  );
}
