"use client";

// Poznámky (docs/28 §F1): volný text jako notes. Výchozí soukromé, „Ukázat lékaři“ je zpřístupní ve složce pacienta,
// „Na kontrolu“ je vytáhne do přípravy na kontrolu.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Brand } from "@/components/logo";
import { useForceLight } from "@/components/theme-toggle";

type Note = { id: number; note_date: string; text: string; shared: boolean; for_visit: boolean };
const cz = (s: string) => new Date(s).toLocaleDateString("cs-CZ", { day: "numeric", month: "numeric", year: "numeric" });

export function MyNotes({ token }: { token: string }) {
  useForceLight();
  const base = `/api/v1/patient-app/${encodeURIComponent(token)}/notes`;
  const [rows, setRows] = useState<Note[] | null>(null);
  const [edit, setEdit] = useState<Note | null>(null);
  const [text, setText] = useState("");
  const [shared, setShared] = useState(false);
  const [forVisit, setForVisit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try { const r = await fetch(base, { cache: "no-store" }); setRows(r.ok ? await r.json() : []); } catch { setRows((x) => x ?? []); }
  }, [base]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  function start(n: Note | null) { setEdit(n); setText(n?.text ?? ""); setShared(n?.shared ?? false); setForVisit(n?.for_visit ?? false); setMsg(null); }
  async function save() {
    if (!text.trim()) return;
    setBusy(true); setMsg(null);
    try {
      const r = await fetch(edit ? `${base}/${edit.id}` : base, { method: edit ? "PUT" : "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: text.trim(), shared, for_visit: forVisit }) });
      if (r.ok) { start(null); setMsg({ ok: true, text: shared ? "Uloženo. Lékař poznámku uvidí ve vaší kartě." : "Uloženo. Poznámku vidíte jen vy." }); await load(); }
      else setMsg({ ok: false, text: "Poznámku se nepodařilo uložit (nejvýš 2 000 znaků)." });
    } catch { setMsg({ ok: false, text: "Telefon je bez připojení. Uložte to prosím později." }); }
    setBusy(false);
  }
  async function remove(n: Note) {
    await fetch(`${base}/${n.id}`, { method: "DELETE" }).catch(() => undefined);
    if (edit?.id === n.id) start(null);
    await load();
  }

  return (
    <div className="min-h-dvh bg-surface">
      <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-4 px-4 pb-6 pt-[max(1.5rem,env(safe-area-inset-top))] text-foreground">
        <header>
          <Link href={`/pacient/${token}`} className="mb-2 flex min-h-11 w-fit items-center text-[17px] font-semibold text-primary">‹ Zpět</Link>
          <Brand sub="Spánková ambulance" />
          <h1 className="mt-4 text-3xl font-bold">Poznámky</h1>
          <p className="mt-1 text-[17px] text-muted">Zapište si cokoli: jak jste spal(a), co vás trápí, na co se chcete zeptat při kontrole.</p>
        </header>

        <section className="rounded-2xl border border-line bg-white shadow-[var(--shadow-card)] p-4">
          <label className="flex flex-col gap-1 text-base font-bold">{edit ? "Upravit poznámku" : "Nová poznámka"}
            <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} rows={4} data-testid="note-text"
              className="rounded-xl border-2 border-line p-3 text-[17px] font-normal" />
          </label>
          <label className="mt-3 flex min-h-12 items-center gap-3 text-[17px]">
            <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} className="size-6" data-testid="note-shared" />
            Ukázat lékaři
          </label>
          <label className="flex min-h-12 items-center gap-3 text-[17px]">
            <input type="checkbox" checked={forVisit} onChange={(e) => { setForVisit(e.target.checked); if (e.target.checked) setShared(true); }} className="size-6" />
            Chci to probrat na kontrole
          </label>
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={save} disabled={busy || !text.trim()} data-testid="note-save"
              className="flex min-h-14 flex-1 items-center justify-center rounded-xl bg-primary text-[17px] font-semibold text-white disabled:opacity-40">{busy ? "Ukládám…" : "Uložit"}</button>
            {edit && <button type="button" onClick={() => start(null)} className="min-h-14 rounded-xl border-2 border-line px-4 text-[17px] font-semibold">Zrušit</button>}
          </div>
        </section>
        {msg && <p role={msg.ok ? "status" : "alert"} className={`rounded-xl p-3 text-[17px] ${msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>{msg.text}</p>}

        {rows && rows.length > 0 && (
          <ul className="flex flex-col gap-3" data-testid="note-list">
            {rows.map((n) => (
              <li key={n.id} className="rounded-2xl border border-line bg-white shadow-[var(--shadow-card)] p-4">
                <div className="flex flex-wrap items-center gap-2 text-[15px] text-muted">
                  <span>{cz(n.note_date)}</span>
                  <span className={`rounded-full px-2 py-0.5 text-sm font-semibold ${n.shared ? "bg-sky-50 text-sky-900" : "bg-surface"}`}>{n.shared ? "vidí lékař" : "jen pro mě"}</span>
                  {n.for_visit && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-sm font-semibold text-amber-900">na kontrolu</span>}
                </div>
                <p className="mt-1 whitespace-pre-wrap text-[17px] leading-snug">{n.text}</p>
                <div className="mt-2 flex gap-2">
                  <button type="button" onClick={() => start(n)} className="min-h-11 rounded-lg px-3 text-[15px] font-semibold text-primary">Upravit</button>
                  <button type="button" onClick={() => remove(n)} className="min-h-11 rounded-lg px-3 text-[15px] font-semibold text-primary">Smazat</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
