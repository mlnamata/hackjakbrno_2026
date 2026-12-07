"use client";

// Zprávy od pacientů (docs/28 §F2): lékař i sestra vidí vlákna z pacientské aplikace, odpoví, převezmou a uzavřou.
// Odpověď se pacientovi ukáže v aplikaci jako upozornění. Text odpovědi píše vždy člověk.
// Konverzaci může začít i personál (Nová zpráva pacientovi), např. žádost o fotku nebo zprávu. U fotek a skenů
// od pacienta jde text přečíst (OCR), zkontrolovat a uložit do záznamu (components/attachment-ocr.tsx).
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Paperclip, Sparkles, SquarePen } from "@/components/icons";
import { AttachmentView, type Attachment } from "@/components/attachment";
import { AttachmentOcr } from "@/components/attachment-ocr";
import { PatientSearch, type Picked } from "@/components/patient-search";
import { Button, Card, Empty, ErrorBox, PageHeader, Pill } from "@/components/ui";
import { ApiError, api, postJson } from "@/lib/api";
import { nameOr, usePatientNames } from "@/lib/patient-names";

type Msg = { id: number; author: "patient" | "staff"; author_label: string | null; text: string; created_at: string; image_url: string | null; attachment?: Attachment | null };
type Thread = { id: number; patient_id: string; patient_display: string; topic_label: string; status: string; status_label: string;
  assigned_to: string | null; unread: number; updated_at: string; last: { author: string; text: string } | null; messages?: Msg[] };

const FILTERS: [string, string][] = [["active", "Aktivní"], ["open", "Čeká na odpověď"], ["closed", "Uzavřené"], ["all", "Vše"]];
const when = (s: string) => new Date(s).toLocaleString("cs-CZ", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });
const QUICK = ["Děkujeme za zprávu, ozveme se vám telefonicky.", "Přijďte prosím do ambulance, domluvíme výměnu masky.", "Objednejte se prosím na kontrolu."];
// žádosti personálu na začátek konverzace (pacient odpoví textem nebo přiloží fotku či sken)
const REQUESTS = [
  "Pošlete nám prosím fotku štítku na přístroji (typ a výrobní číslo).",
  "Pošlete nám prosím fotku nebo sken zprávy od jiného lékaře.",
  "Vyfoťte prosím obrazovku přístroje s údaji o používání za poslední měsíc.",
  "Pošlete nám prosím fotku masky, případně místa, kde vás tlačí.",
];
const TOPIC_OPTIONS: [string, string][] = [["zadost", "Žádost ambulance"], ["maska", "Maska a pomůcky"], ["pristroj", "Přístroj a tlak"],
  ["termin", "Termín"], ["vysetreni", "Vyšetření a výsledky"], ["jine", "Jiné"]];

export default function Page() {
  return <Suspense fallback={<p className="text-muted">Načítám…</p>}><PatientMessagesPage /></Suspense>;
}

/** `?thread=ID` otevře konverzaci, `?patient=S001` ukáže jen konverzace pacienta (odkaz ze složky a menu pacienta). */
function PatientMessagesPage() {
  const params = useSearchParams();
  const patient = params.get("patient");
  const initialThread = Number(params.get("thread")) || null;
  const names = usePatientNames();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [filter, setFilter] = useState("active");
  const [rows, setRows] = useState<Thread[] | null>(null);
  const [open, setOpen] = useState<Thread | null>(null);
  const [text, setText] = useState("");
  const [me, setMe] = useState<string>("Spánková ambulance");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const [compose, setCompose] = useState<Picked | null>(null); // nová konverzace od personálu
  const [topic, setTopic] = useState("zadost");
  const [aiText, setAiText] = useState<string | null>(null); // text v poli pochází z AI návrhu (do odeslání)

  const load = useCallback(async () => {
    const q = new URLSearchParams({ status: patient ? "all" : filter, ...(patient ? { patient_id: patient } : {}) });
    try {
      const list = await api<Thread[]>(`/threads?${q}`);
      setRows(list);
      // nic není otevřené a nepřišlo se z odkazu: na širší obrazovce rovnou otevřít první zprávu, která čeká na odpověď
      // (jen bez parametrů v adrese: s ?vlakno= nebo ?patient= rozhoduje odkaz, a nikdy nepřepíše výběr uživatele)
      const params = new URLSearchParams(window.location.search);
      const first = list.find((t) => t.status === "open");
      if (!params.has("vlakno") && !params.has("patient") && first && window.matchMedia("(min-width: 1024px)").matches) {
        void api<Thread>(`/threads/${first.id}`).then((t) => setOpen((cur) => cur ?? t)).catch(() => undefined);
      }
    } catch (e) { setErr(e instanceof ApiError ? e.message : String(e)); setRows([]); }
  }, [filter, patient]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);
  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((m) => { if (m?.label) setMe(m.label); }).catch(() => undefined);
  }, []);

  // proklik z Přehledu: /zpravy-pacientu?vlakno=12 rovnou otevře vlákno
  useEffect(() => {
    const id = Number(new URLSearchParams(window.location.search).get("vlakno"));
    if (id) void Promise.resolve().then(() => show(id));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function show(id: number) {
    setErr(null);
    setCompose(null);
    try { setOpen(await api<Thread>(`/threads/${id}`)); setText(""); setAiText(null); await load(); } catch (e) { setErr(e instanceof ApiError ? e.message : String(e)); }
  }
  useEffect(() => { if (initialThread) void Promise.resolve().then(() => show(initialThread)); }, [initialThread]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Lékař nebo sestra pošle pacientovi soubor (PDF návod, zprávu, fotku); text odpovědi je popisek přílohy. */
  async function attach(f: File | undefined) {
    if (!f || !open) return;
    setBusy(true); setErr(null);
    const fd = new FormData(); fd.append("file", f, f.name); fd.append("author_label", me);
    if (text.trim()) fd.append("text", text.trim());
    try {
      const r = await fetch(`/api/v1/threads/${open.id}/attachment`, { method: "POST", body: fd });
      if (r.ok) { setOpen(await r.json()); setText(""); await load(); }
      else setErr(r.status === 413 ? "Soubor je moc velký (nejvýš 8 MB)." : r.status === 415 ? "Tento typ souboru nelze poslat (povoleno: PDF, fotky, Word, text, CSV)." : "Přílohu se nepodařilo odeslat.");
    } catch { setErr("Přílohu se nepodařilo odeslat."); }
    if (fileRef.current) fileRef.current.value = "";
    setBusy(false);
  }
  function startNew(p: Picked) {
    setPicking(false); setCompose(p); setOpen(null); setText(""); setTopic("zadost"); setErr(null);
  }
  async function sendNew() {
    if (!compose || !text.trim()) return;
    setBusy(true); setErr(null);
    try {
      const t = await postJson<Thread>("/threads", { patient_id: compose.id, topic, text: text.trim(), author_label: me });
      setCompose(null); setText(""); setOpen(t); await load();
    } catch (e) { setErr(e instanceof ApiError ? e.message : String(e)); }
    setBusy(false);
  }
  async function suggest() {
    if (!open) return;
    setBusy(true); setErr(null);
    try {
      const r = await postJson<{ text: string }>(`/threads/${open.id}/suggest`, {});
      setText(r.text); setAiText(r.text);
    } catch (e) {
      setErr(e instanceof ApiError && e.status === 503 ? "AI návrh teď není k dispozici, napište odpověď ručně." : e instanceof ApiError ? e.message : String(e));
    }
    setBusy(false);
  }
  async function act(path: string, body: unknown = {}) {
    if (!open) return;
    setBusy(true); setErr(null);
    try { setOpen(await postJson<Thread>(`/threads/${open.id}/${path}`, body)); await load(); if (path === "messages") { setText(""); setAiText(null); } }
    catch (e) { setErr(e instanceof ApiError ? e.message : String(e)); }
    setBusy(false);
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={patient ? `Zprávy s pacientem ${nameOr(names, patient, patient)}` : "Zprávy od pacientů"}
        sub="Dotazy z pacientské aplikace s přílohami (fotky, PDF, dokumenty). Pacient vidí, že odpovídáme do 2 pracovních dnů."
        back={patient ? <Link href={`/pacienti/${patient}`} className="mb-1 inline-flex min-h-10 items-center text-[0.92rem] font-semibold text-primary hover:underline">← Pacient</Link> : undefined}
        actions={<Button onClick={() => (patient ? startNew({ id: patient, display: nameOr(names, patient, patient) }) : setPicking(true))}>
          <span className="inline-flex items-center gap-2" data-testid="new-thread"><SquarePen className="size-4" aria-hidden="true" />Nová zpráva pacientovi</span>
        </Button>} />
      <PatientSearch open={picking} onClose={() => setPicking(false)} title="Nová zpráva: vyberte pacienta"
        actions={(p) => <Button size="sm" onClick={() => startNew(p)}>Napsat zprávu</Button>} />
      <ErrorBox error={err} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Card title="Konverzace" actions={patient ? <Link href="/zpravy-pacientu" className="text-sm font-semibold text-primary underline">Všichni pacienti</Link> :
          <div className="flex flex-wrap gap-1" role="group" aria-label="Filtr">
            {FILTERS.map(([k, l]) => (
              <button key={k} type="button" onClick={() => setFilter(k)} aria-pressed={filter === k}
                className={`min-h-9 rounded-md px-3 text-sm ${filter === k ? "bg-primary text-white" : "border border-line"}`}>{l}</button>
            ))}
          </div>}>
          {rows === null ? <p className="text-muted">Načítám…</p> : rows.length === 0 ? <Empty>Žádné zprávy.</Empty> : (
            <ul className="flex flex-col divide-y divide-line" data-testid="staff-threads">
              {rows.map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={() => void show(t.id)} data-testid={`staff-thread-${t.id}`}
                    className={`w-full px-2 py-3 text-left hover:bg-surface ${open?.id === t.id ? "bg-primary-soft" : ""}`}>
                    <span className="flex items-center justify-between gap-2 font-semibold">{nameOr(names, t.patient_id, t.patient_display)}
                      {t.unread > 0 ? <Pill tone="bad">nové</Pill> : <Pill tone={t.status === "open" ? "warn" : t.status === "answered" ? "ok" : "neutral"}>{t.status_label}</Pill>}</span>
                    <span className="block text-sm text-muted">{t.topic_label} · {when(t.updated_at)}{t.assigned_to ? ` · řeší ${t.assigned_to}` : ""}</span>
                    {t.last && <span className="mt-0.5 line-clamp-1 block text-sm">{t.last.text}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {compose ? (
          <Card title={<>Nová zpráva · {nameOr(names, compose.id, compose.display)}</>}
            actions={<Button variant="ghost" size="sm" onClick={() => setCompose(null)}>Zrušit</Button>}>
            <div className="flex flex-col gap-3" data-testid="new-thread-form">
              <label className="flex flex-col gap-1 text-sm font-semibold">Téma
                <select value={topic} onChange={(e) => setTopic(e.target.value)} className="h-11 rounded-md border border-line bg-white px-3 text-[16px] font-normal">
                  {TOPIC_OPTIONS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </label>
              <div className="flex flex-wrap gap-1">
                {REQUESTS.map((q) => <button key={q} type="button" onClick={() => setText(q)} className="rounded-md border border-line px-2 py-1 text-left text-sm hover:bg-surface">{q}</button>)}
              </div>
              <label className="flex flex-col gap-1 text-sm font-semibold">Zpráva (podepíše se: {me})
                <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} maxLength={2000} data-testid="new-thread-text"
                  className="rounded-md border border-line p-3 text-[15px] font-normal" />
              </label>
              <p className="text-xs text-muted">Pacient zprávu uvidí v aplikaci a může odpovědět textem nebo přiložit fotku či sken. Bez diagnóz a výsledků, pokud to není nutné.</p>
              <div><Button disabled={busy || !text.trim()} onClick={() => void sendNew()}><span data-testid="new-thread-send">Odeslat pacientovi</span></Button></div>
            </div>
          </Card>
        ) : open ? (
          <Card title={<>{open.topic_label} · <Link href={`/pacienti/${open.patient_id}`} className="text-primary underline">{nameOr(names, open.patient_id, open.patient_display)}</Link></>}
            actions={<div className="flex gap-2">
              <Button variant="secondary" size="sm" disabled={busy} onClick={() => void act("assign", { assigned_to: me })}>Převzít</Button>
              {open.status !== "closed" && <Button variant="ghost" size="sm" disabled={busy} onClick={() => void act("close")}>Uzavřít</Button>}
            </div>}>
            <ol className="flex flex-col gap-3" data-testid="staff-thread">
              {(open.messages ?? []).map((m) => (
                <li key={m.id} className={`max-w-[85%] rounded-lg p-3 ${m.author === "staff" ? "self-end bg-primary-soft" : "self-start border border-line"}`}>
                  <p className="text-xs font-semibold text-muted">{m.author === "patient" ? "Pacient" : m.author_label} · {when(m.created_at)}</p>
                  {m.attachment ? <>
                    <AttachmentView att={m.attachment} caption={m.text} alt={m.author === "patient" ? "Fotka od pacienta" : "Fotka od ambulance"} />
                    {m.author === "patient" && !m.attachment.missing && ["image", "pdf"].includes(m.attachment.kind ?? "") &&
                      <AttachmentOcr key={m.attachment.id} patientId={open.patient_id} att={m.attachment} me={me} />}
                  </>
                    : m.image_url
                      // eslint-disable-next-line @next/next/no-img-element -- fotka z API za přihlášením
                      ? <a href={m.image_url} target="_blank" rel="noreferrer"><img src={m.image_url} alt="Fotka od pacienta" className="mt-1 max-h-64 rounded" /></a>
                      : <p className="mt-1 whitespace-pre-wrap">{m.text}</p>}
                </li>
              ))}
            </ol>
            {open.status === "closed" ? <p className="mt-4 text-muted">Konverzace je uzavřená.</p> : (
              <div className="mt-4 flex flex-col gap-2">
                <div className="flex flex-wrap gap-1">
                  {QUICK.map((q) => <button key={q} type="button" onClick={() => setText(q)} className="rounded-md border border-line px-2 py-1 text-sm hover:bg-surface">{q}</button>)}
                </div>
                <label className="flex flex-col gap-1 text-sm font-semibold">Odpověď (podepíše se: {me})
                  {aiText !== null && <span className="text-[0.85rem] font-semibold text-ai">Návrh AI — zkontrolujte před odesláním</span>}
                  <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} maxLength={2000} data-testid="staff-reply"
                    className={`rounded-md border p-3 text-[15px] font-normal ${aiText !== null ? "border-dashed border-ai bg-ai-soft" : "border-line"}`} />
                </label>
                <p className="text-xs text-muted">Bez diagnóz a výsledků do zprávy, pokud to není nutné. Při akutních potížích pacientovi zavolejte.</p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button disabled={busy || !text.trim()} onClick={() => void act("messages", { text: text.trim(), author_label: me, ai_suggested: aiText !== null })}>Odeslat odpověď</Button>
                  <Button variant="secondary" disabled={busy} onClick={() => void suggest()}>
                    <span className="inline-flex items-center gap-2" data-testid="staff-suggest"><Sparkles className="size-4" aria-hidden="true" />Navrhnout odpověď (AI)</span>
                  </Button>
                  <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg bg-white px-4 text-[0.95rem] font-semibold text-primary ring-1 ring-inset ring-line hover:bg-primary-soft">
                    <Paperclip aria-hidden="true" className="size-4" />Přiložit soubor
                    <input ref={fileRef} type="file" className="sr-only" data-testid="staff-attach" disabled={busy}
                      accept="image/*,application/pdf,.pdf,.doc,.docx,.txt,.csv,.json,.xml,.hl7"
                      onChange={(e) => void attach(e.target.files?.[0])} />
                  </label>
                  <span className="text-xs text-muted">Text výše se pošle jako popisek přílohy.</span>
                </div>
              </div>
            )}
          </Card>
        ) : <Card><Empty>Vyberte konverzaci vlevo.</Empty></Card>}
      </div>
    </div>
  );
}
