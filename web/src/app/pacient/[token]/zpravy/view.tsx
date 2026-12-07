"use client";

// Zprávy lékaři a sestře (docs/28 §F2): vlákna podle tématu, text a fotka (otlak, maska). Nejsou pro akutní stavy.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AttachmentView, type Attachment } from "@/components/attachment";
import { Brand } from "@/components/logo";
import { useForceLight } from "@/components/theme-toggle";

type Msg = { id: number; author: "patient" | "staff"; author_label: string | null; text: string; created_at: string; image_url: string | null; attachment?: Attachment | null };
type Thread = { id: number; topic: string; topic_label: string; status: string; status_label: string; unread: number; updated_at: string; last: { author: string; text: string } | null; messages?: Msg[] };
const TOPICS: [string, string][] = [["maska", "Maska a pomůcky"], ["pristroj", "Přístroj a tlak"], ["termin", "Termín"], ["vysetreni", "Vyšetření a výsledky"], ["jine", "Jiné"]];
/** Fotka z telefonu bývá několik MB: zmenšíme ji na nejvýš 1600 px (JPEG) ještě před odesláním. */
async function shrink(file: File): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("toBlob"))), "image/jpeg", 0.85));
  } catch {
    return file;
  }
}
const when = (s: string) => new Date(s).toLocaleString("cs-CZ", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });

export function MyMessages({ token }: { token: string }) {
  useForceLight();
  const base = `/api/v1/patient-app/${encodeURIComponent(token)}/threads`;
  const [rows, setRows] = useState<Thread[] | null>(null);
  const [open, setOpen] = useState<Thread | null>(null);
  const [creating, setCreating] = useState(false);
  const [topic, setTopic] = useState("maska");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { const r = await fetch(base, { cache: "no-store" }); setRows(r.ok ? await r.json() : []); } catch { setRows((x) => x ?? []); }
  }, [base]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  async function openThread(id: number) {
    const r = await fetch(`${base}/${id}`, { cache: "no-store" }).catch(() => null);
    if (r?.ok) { setOpen(await r.json()); setCreating(false); setText(""); setErr(null); }
  }
  async function send() {
    if (!text.trim()) return;
    setBusy(true); setErr(null);
    try {
      const r = open
        ? await fetch(`${base}/${open.id}/messages`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: text.trim() }) })
        : await fetch(base, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ topic, text: text.trim() }) });
      if (r.ok) { setOpen(await r.json()); setCreating(false); setText(""); await load(); }
      else setErr(r.status === 429 ? "Dnes jste už poslal(a) hodně zpráv. Zkuste to prosím zítra nebo zavolejte." : r.status === 409 ? "Konverzace je uzavřená. Napište prosím novou zprávu." : "Zprávu se nepodařilo odeslat.");
    } catch { setErr("Telefon je bez připojení. Zkuste to prosím později."); }
    setBusy(false);
  }
  /** Příloha: fotka (zmenšená v telefonu), PDF, zpráva od jiného lékaře, dokument. Text zprávy se pošle jako popisek. */
  async function attach(f: File | undefined) {
    if (!f || !open) return;
    setBusy(true); setErr(null);
    const isPhoto = f.type.startsWith("image/") && f.type !== "image/heic";
    const fd = new FormData();
    fd.append("file", isPhoto ? await shrink(f) : f, isPhoto ? "foto.jpg" : f.name);
    if (text.trim()) fd.append("text", text.trim());
    const r = await fetch(`${base}/${open.id}/attachment`, { method: "POST", body: fd }).catch(() => null);
    if (r?.ok) { setOpen(await r.json()); setText(""); await load(); }
    else setErr(r?.status === 413 ? "Soubor je moc velký (nejvýš 8 MB)." : r?.status === 415 ? "Tento soubor poslat nejde. Pošlete prosím fotku, PDF nebo dokument." : r?.status === 409 ? "Konverzace je uzavřená." : "Přílohu se nepodařilo poslat.");
    setBusy(false);
  }

  const composer = (
    <section className="rounded-2xl border border-line bg-white shadow-[var(--shadow-card)] p-4">
      {!open && (
        <fieldset className="mb-3">
          <legend className="mb-2 text-base font-bold">Čeho se zpráva týká?</legend>
          <div className="flex flex-wrap gap-2">
            {TOPICS.map(([k, l]) => (
              <button key={k} type="button" onClick={() => setTopic(k)} aria-pressed={topic === k} data-testid={`msg-topic-${k}`}
                className={`min-h-11 rounded-full border-2 px-4 text-base font-semibold ${topic === k ? "border-primary bg-primary text-white" : "border-line"}`}>{l}</button>
            ))}
          </div>
        </fieldset>
      )}
      <label className="flex flex-col gap-1 text-base font-bold">{open ? "Odpovědět" : "Vaše zpráva"}
        <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} rows={4} data-testid="msg-text"
          className="rounded-xl border-2 border-line p-3 text-[17px] font-normal" />
      </label>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={busy || !text.trim()} onClick={() => void send()} data-testid="msg-send"
          className="h-12 flex-1 rounded-xl bg-primary px-5 text-[17px] font-semibold text-white disabled:opacity-50">Odeslat</button>
        {open && open.status !== "closed" && (
          <label className="flex h-12 cursor-pointer items-center rounded-xl border-2 border-line px-4 text-[17px] font-semibold">
            Přidat fotku nebo soubor
            <input type="file" accept="image/*,application/pdf,.pdf,.doc,.docx,.txt" className="sr-only" disabled={busy}
              onChange={(e) => { void attach(e.target.files?.[0]); e.target.value = ""; }} data-testid="msg-photo" />
          </label>
        )}
      </div>
      {err && <p role="status" className="mt-2 text-base font-semibold text-red-800">{err}</p>}
    </section>
  );

  return (
    <div className="min-h-dvh bg-surface">
      <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-4 px-4 pb-6 pt-[max(1.5rem,env(safe-area-inset-top))] text-foreground">
        <header>
          {open || creating
            ? <button type="button" onClick={() => { setOpen(null); setCreating(false); setErr(null); }} className="mb-2 flex min-h-11 w-fit items-center text-[17px] font-semibold text-primary">‹ Všechny zprávy</button>
            : <Link href={`/pacient/${token}`} className="mb-2 flex min-h-11 w-fit items-center text-[17px] font-semibold text-primary">‹ Zpět</Link>}
          <Brand sub="Spánková ambulance" />
          <h1 className="mt-4 text-3xl font-bold">{open ? open.topic_label : "Zprávy"}</h1>
          <p className="mt-2 rounded-xl bg-amber-50 p-3 text-base text-amber-900" data-testid="msg-notice">
            Zprávy čteme v pracovní dny, odpovídáme do 2 pracovních dnů. <strong>Při zhoršení zdraví volejte 155.</strong>
          </p>
        </header>

        {open ? (
          <>
            <ol className="flex flex-col gap-3" data-testid="msg-thread">
              {(open.messages ?? []).map((m) => (
                <li key={m.id} className={`max-w-[85%] rounded-2xl p-3 ${m.author === "patient" ? "self-end bg-primary text-white" : "self-start border border-line bg-white"}`}>
                  <p className={`text-sm font-semibold ${m.author === "patient" ? "text-white/80" : "text-muted"}`}>{m.author === "patient" ? "Vy" : m.author_label ?? "Spánková ambulance"} · {when(m.created_at)}</p>
                  {m.attachment ? <div className="text-[17px]"><AttachmentView att={m.attachment} caption={m.text} tone={m.author === "patient" ? "onPrimary" : "default"} alt={m.author === "patient" ? "Poslaná fotka" : "Fotka od ambulance"} /></div>
                    : m.image_url
                      // eslint-disable-next-line @next/next/no-img-element -- soukromá fotka přes proxy, bez optimalizace
                      ? <img src={m.image_url} alt="Poslaná fotka" className="mt-1 max-h-64 rounded-lg" />
                      : <p className="mt-1 whitespace-pre-wrap text-[17px]">{m.text}</p>}
                </li>
              ))}
            </ol>
            {open.status === "closed"
              ? <p className="text-base text-muted">Konverzace je uzavřená. Pro nový dotaz napište novou zprávu.</p>
              : composer}
          </>
        ) : creating ? composer : (
          <>
            <button type="button" onClick={() => { setCreating(true); setText(""); setErr(null); }} data-testid="msg-new"
              className="h-14 rounded-2xl bg-primary text-lg font-semibold text-white">Napsat novou zprávu</button>
            {rows === null ? <p className="text-lg text-muted">Načítám…</p> : rows.length === 0 ? (
              <p className="text-lg text-muted">Zatím jste nikomu nenapsal(a).</p>
            ) : (
              <ul className="flex flex-col gap-2" data-testid="msg-list">
                {rows.map((t) => (
                  <li key={t.id}>
                    <button type="button" onClick={() => void openThread(t.id)} className="w-full rounded-2xl border border-line bg-white shadow-[var(--shadow-card)] p-4 text-left">
                      <span className="flex items-center justify-between gap-2 text-lg font-bold">{t.topic_label}
                        {t.unread > 0 && <span className="rounded-full bg-primary px-2.5 py-0.5 text-sm text-white">nová odpověď</span>}</span>
                      <span className="block text-base text-muted">{t.status_label} · {when(t.updated_at)}</span>
                      {t.last && <span className="mt-1 line-clamp-2 block text-base">{t.last.author === "patient" ? "Vy: " : ""}{t.last.text}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </main>
    </div>
  );
}
