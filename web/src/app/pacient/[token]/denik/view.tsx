"use client";

// Můj deník (aplikace pacienta): pacient si zapíše, co se děje (nemoc, špatný spánek, potíže s maskou, cesta bez
// přístroje). Lékař to vidí ve složce pacienta a u varování na nenošení přístroje jako souvislost.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Brand } from "@/components/logo";
import { useForceLight } from "@/components/theme-toggle";

type Entry = { id: number; kind: string; label: string; date_from: string; date_to: string | null; note: string | null };
const KINDS: [string, string, string][] = [
  ["nemoc", "Jsem nemocný/á", "rýma, chřipka, horečka…"],
  ["maska", "Potíže s maskou", "tlačí, uniká vzduch, otlaky"],
  ["spatny_spanek", "Špatně jsem spal(a)", ""],
  ["cesta", "Jsem na cestách bez přístroje", ""],
  ["jine", "Něco jiného", ""],
];
const iso = (d: Date) => d.toISOString().slice(0, 10);
const cz = (s: string) => new Date(s).toLocaleDateString("cs-CZ", { day: "numeric", month: "numeric", year: "numeric" });

export function MyDiary({ token }: { token: string }) {
  useForceLight();
  const [rows, setRows] = useState<Entry[] | null>(null);
  const [kind, setKind] = useState<string | null>(() => (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("nemoc") === "1" ? "nemoc" : null));
  const [from, setFrom] = useState(iso(new Date()));
  const [minSick] = useState(() => iso(new Date(Date.now() - 7 * 864e5))); // nemoc nejvýš 7 dní zpětně
  const [to, setTo] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const base = `/api/v1/patient-app/${encodeURIComponent(token)}/diary`;

  const load = useCallback(async () => {
    try { const r = await fetch(base, { cache: "no-store" }); setRows(r.ok ? await r.json() : []); } catch { setRows((x) => x ?? []); }
  }, [base]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  async function save() {
    if (!kind) return;
    setBusy(true); setMsg(null);
    try {
      const r = await fetch(base, { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind, date_from: from, date_to: to || undefined, note: note.trim() || undefined }) });
      if (r.ok) { const wasSick = kind === "nemoc"; setKind(null); setTo(""); setNote(""); setMsg({ ok: true, text: wasSick ? "Zapsáno. Noci, kdy jste nemocný/á, se do plnění plánu nepočítají (nejvýš 14 nocí). Až budete zdraví, dejte vědět na hlavní obrazovce." : "Zapsáno. Lékař to uvidí ve vaší kartě." }); await load(); }
      else setMsg({ ok: false, text: r.status === 422 ? (kind === "nemoc" ? "Nemoc jde zapsat nejvýš 7 dní zpětně a „do“ nesmí být dřív než „od“." : "Zkontrolujte prosím data (do kdy nesmí být dřív než od kdy).") : "Zápis se nepodařil, zkuste to znovu." });
    } catch { setMsg({ ok: false, text: "Telefon je bez připojení. Zapište to prosím později." }); }
    setBusy(false);
  }
  async function remove(id: number) {
    await fetch(`${base}/${id}`, { method: "DELETE" }).catch(() => undefined);
    await load();
  }

  return (
    <div className="min-h-dvh bg-surface">
      <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-4 px-4 pb-6 pt-[max(1.5rem,env(safe-area-inset-top))] text-foreground">
        <header>
          <Link href={`/pacient/${token}`} className="mb-2 flex min-h-11 w-fit items-center text-[17px] font-semibold text-primary">‹ Zpět</Link>
          <Brand sub="Spánková ambulance" />
          <h1 className="mt-4 text-3xl font-bold">Můj deník</h1>
          <p className="mt-1 text-[17px] text-muted">Zapište si, co se děje. Když přístroj nějakou noc nepoužijete, lékař bude vědět proč.</p>
        </header>

        <section className="rounded-2xl border border-line bg-white shadow-[var(--shadow-card)] p-4">
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-base font-bold">Co se děje?</legend>
            {KINDS.map(([k, l, hint]) => (
              <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(kind === k ? null : k)} data-testid={`diary-${k}`}
                className={`min-h-14 rounded-xl border-2 px-4 py-2 text-left ${kind === k ? "border-primary bg-primary-soft" : "border-line"}`}>
                <span className="block text-[18px] font-semibold">{l}</span>{hint && <span className="block text-[15px] text-muted">{hint}</span>}
              </button>
            ))}
          </fieldset>
          {kind && (
            <div className="mt-4 flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1 text-base font-bold">Od
                  <input type="date" value={from} max={iso(new Date())} min={kind === "nemoc" ? minSick : undefined} onChange={(e) => setFrom(e.target.value)} className="h-14 rounded-xl border-2 border-line px-3 text-[17px] font-normal" />
                </label>
                <label className="flex flex-col gap-1 text-base font-bold">Do (nepovinné)
                  <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="h-14 rounded-xl border-2 border-line px-3 text-[17px] font-normal" />
                </label>
              </div>
              <label className="flex flex-col gap-1 text-base font-bold">Poznámka (nepovinné)
                <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={2} className="rounded-xl border-2 border-line p-3 text-[17px] font-normal" />
              </label>
              <button type="button" onClick={save} disabled={busy || !from} data-testid="diary-save"
                className="flex min-h-14 items-center justify-center rounded-xl bg-primary text-[17px] font-semibold text-white disabled:opacity-40">{busy ? "Ukládám…" : "Zapsat"}</button>
            </div>
          )}
        </section>
        {msg && <p role={msg.ok ? "status" : "alert"} className={`rounded-xl p-3 text-[17px] ${msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>{msg.text}</p>}

        {rows && rows.length > 0 && (
          <section className="rounded-2xl border border-line bg-white shadow-[var(--shadow-card)] p-4">
            <h2 className="text-base font-bold">Zapsáno</h2>
            <ul className="mt-2 divide-y divide-line" data-testid="diary-list">
              {rows.map((r) => (
                <li key={r.id} className="flex items-start justify-between gap-3 py-3">
                  <span>
                    <span className="block text-[17px] font-semibold first-letter:uppercase">{r.label}</span>
                    <span className="block text-[15px] text-muted">{cz(r.date_from)}{r.date_to ? ` – ${cz(r.date_to)}` : " – dosud"}{r.note ? ` · ${r.note}` : ""}</span>
                  </span>
                  <button type="button" onClick={() => remove(r.id)} className="min-h-11 shrink-0 rounded-lg px-3 text-[15px] font-semibold text-primary">Smazat</button>
                </li>
              ))}
            </ul>
          </section>
        )}
        <p className="mt-auto text-center text-xs text-muted">Při zhoršení zdraví volejte ambulanci nebo linku 155. Deník lékař nečte průběžně.</p>
      </main>
    </div>
  );
}
