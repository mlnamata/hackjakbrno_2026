"use client";

// Pomůcky a komponenty (#64): pacient požádá sestru o masku, filtry, hadici nebo zvlhčovač a vidí stav žádosti.
// Nárok počítá backend (pravidla pojišťovny); požádat jde i bez nároku, sestra pak ví, že je to výjimka.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Brand } from "@/components/logo";
import { useForceLight } from "@/components/theme-toggle";

type Comp = { code: string; label: string; entitled_now: boolean; due: string | null };
type Req = { id: number; created_at: string; labels: string[]; note: string | null; status: string; status_label: string };

const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("cs-CZ", { day: "numeric", month: "long", year: "numeric" }) : "");
const TONE: Record<string, string> = { open: "bg-sky-50 text-sky-900", ready: "bg-emerald-50 text-emerald-800", done: "bg-surface text-muted", rejected: "bg-amber-50 text-amber-900" };

export function MyAids({ token }: { token: string }) {
  useForceLight();
  const [comps, setComps] = useState<Comp[] | null>(null);
  const [reqs, setReqs] = useState<Req[]>([]);
  const [pick, setPick] = useState<Set<string>>(new Set());
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/v1/patient-app/${encodeURIComponent(token)}/components`, { cache: "no-store" });
      if (!r.ok) { setMsg({ ok: false, text: "Odkaz není platný. Požádejte ambulanci o nový." }); setComps([]); return; }
      const d = await r.json(); setComps(d.components); setReqs(d.requests);
    } catch { setMsg({ ok: false, text: "Telefon je bez připojení. Zkuste to prosím později." }); setComps((c) => c ?? []); }
  }, [token]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  async function send() {
    setBusy(true); setMsg(null);
    try {
      const r = await fetch(`/api/v1/patient-app/${encodeURIComponent(token)}/component-requests`, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ components: [...pick], note: note.trim() || undefined }) });
      if (r.ok) { setPick(new Set()); setNote(""); setMsg({ ok: true, text: "Žádost jsme poslali sestře. Ozveme se, až bude připraveno." }); await load(); }
      else setMsg({ ok: false, text: "Žádost se nepodařilo odeslat. Zkuste to prosím znovu." });
    } catch { setMsg({ ok: false, text: "Telefon je bez připojení. Žádost odešlete, až bude připojení." }); }
    setBusy(false);
  }

  const toggle = (c: string) => setPick((s) => { const n = new Set(s); if (n.has(c)) n.delete(c); else n.add(c); return n; });

  return (
    <div className="min-h-dvh bg-surface">
      <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-4 px-4 pb-6 pt-[max(1.5rem,env(safe-area-inset-top))] text-foreground">
        <header>
          <Link href={`/aplikace/${token}`} className="mb-2 flex min-h-11 w-fit items-center text-[17px] font-semibold text-primary">‹ Zpět</Link>
          <Brand sub="Spánková ambulance" />
          <h1 className="mt-4 text-3xl font-bold">Pomůcky a komponenty</h1>
          <p className="mt-1 text-[17px] text-muted">Vyberte, co potřebujete. Sestra žádost připraví a dá vám vědět.</p>
        </header>

        {comps === null ? <p className="text-xl text-muted">Načítám…</p> : comps.length > 0 && (
          <section className="rounded-2xl border border-line bg-white p-4">
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-base font-bold">Co potřebujete</legend>
              {comps.map((c) => (
                <label key={c.code} className={`flex min-h-16 items-center gap-4 rounded-xl border-2 px-4 py-2 ${pick.has(c.code) ? "border-primary bg-primary-soft" : "border-line"}`}>
                  <input type="checkbox" checked={pick.has(c.code)} onChange={() => toggle(c.code)} className="size-6 shrink-0" data-testid={`aid-${c.code}`} />
                  <span>
                    <span className="block text-[18px] font-semibold capitalize">{c.label}</span>
                    <span className={`block text-[15px] ${c.entitled_now ? "text-ok" : "text-muted"}`}>
                      {c.entitled_now ? "Nárok na novou máte" : c.due ? `Nárok vznikne ${date(c.due)}, požádat můžete i tak` : "Požádat můžete i tak"}
                    </span>
                  </span>
                </label>
              ))}
            </fieldset>
            <label className="mt-4 flex flex-col gap-1 text-base font-bold">Poznámka pro sestru (nepovinné)
              <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={2} placeholder="např. maska praská, potřebuji menší velikost"
                className="rounded-xl border-2 border-line p-3 text-[17px] font-normal" />
            </label>
            <button type="button" onClick={send} disabled={busy || pick.size === 0} data-testid="aid-send"
              className="mt-4 flex min-h-14 w-full items-center justify-center rounded-xl bg-primary px-4 text-[17px] font-semibold text-white disabled:opacity-40">
              {busy ? "Odesílám…" : pick.size === 0 ? "Vyberte alespoň jednu položku" : "Poslat žádost sestře"}
            </button>
          </section>
        )}
        {msg && <p role={msg.ok ? "status" : "alert"} className={`rounded-xl p-3 text-[17px] ${msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>{msg.text}</p>}

        {reqs.length > 0 && (
          <section className="rounded-2xl border border-line bg-white p-4">
            <h2 className="text-base font-bold">Moje žádosti</h2>
            <ul className="mt-2 divide-y divide-line" data-testid="aid-requests">
              {reqs.map((r) => (
                <li key={r.id} className="py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[17px] font-semibold capitalize">{r.labels.join(", ")}</span>
                    <span className={`rounded-full px-3 py-1 text-sm font-semibold ${TONE[r.status] ?? ""}`}>{r.status_label}</span>
                  </div>
                  <div className="text-sm text-muted">{date(r.created_at)}{r.note ? ` · ${r.note}` : ""}</div>
                </li>
              ))}
            </ul>
          </section>
        )}
        <p className="mt-auto text-center text-xs text-muted">Nárok se řídí pravidly zdravotní pojišťovny. O výjimce rozhoduje ambulance.</p>
      </main>
    </div>
  );
}
