"use client";

// Složka pacienta (#92): všechno o pacientovi na jednom místě a nahrání libovolného souboru do FHIR.
// Soubor se uloží jako FHIR Binary + DocumentReference, text se z něj vytáhne (PDF, OCR skenu/fotky, Word, text)
// a rozpoznaný export přístroje (Nox, prismaTS, AirView) jde jedním klikem do importu s potvrzením lékařem.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Braces, Download, ExternalLink, FileInput, FileText, Search, Upload, X } from "@/components/icons";
import { KindIcon, fileSize } from "@/components/attachment";
import { Button, Card, Empty, ErrorBox, Loading, PageHeader, Pill } from "@/components/ui";
import { ApiError, api, czDate } from "@/lib/api";

type FileRow = {
  id: string; name: string; title: string; kind: string; kind_label: string; content_type: string; size: number;
  source: string; source_label: string; author: string; created_at: string; text_method: string; text_chars: number;
  text_preview: string; import_kind: string | null; thread_id: number | null;
};
type Item = {
  id: string; category: string; category_label: string; title: string; date: string; detail: string | null;
  fhir: string | null; href: string | null; download: string | null; file?: FileRow; status?: string;
};
type Folder = { patient_id: string; categories: Record<string, string>; counts: Record<string, number>; items: Item[]; partial: string[] };

const METHOD: Record<string, string> = { "pdf-text": "text z PDF", ocr: "OCR (strojově, ověřte)", docx: "text z Wordu", plain: "text souboru", none: "bez textu" };
const IMPORT_LABEL: Record<string, string> = { nox: "Nox (PG/PSG)", prismats: "prismaTS / prismaCLOUD", airview: "ResMed AirView", redcap: "REDCap" };
const UPLOAD_ERR: Record<number, string> = { 413: "Soubor je moc velký (nejvýš 8 MB).", 415: "Tento typ souboru nelze uložit. Povoleno: PDF, fotky, skeny, Word, text, CSV, JSON, XML, HL7.", 422: "Soubor je prázdný." };

export function PatientFolder({ patientId }: { patientId: string }) {
  const router = useRouter();
  const [data, setData] = useState<Folder | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [cat, setCat] = useState<string>("all");
  const [q, setQ] = useState("");
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [viewer, setViewer] = useState<{ title: string; body: string; mono?: boolean } | null>(null);
  const input = useRef<HTMLInputElement | null>(null);

  const load = useCallback(async () => {
    try { setData(await api<Folder>(`/patients/${patientId}/folder`)); setErr(null); }
    catch (e) { setErr(e instanceof ApiError ? e.message : String(e)); }
  }, [patientId]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  async function upload(files: FileList | File[] | null) {
    const list = Array.from(files ?? []);
    if (!list.length) return;
    setMsg(null);
    const done: string[] = [], failed: string[] = [];
    for (const f of list) {
      setBusy(`Ukládám ${f.name}…`);
      const fd = new FormData(); fd.append("file", f, f.name);
      try {
        const r = await fetch(`/api/v1/patients/${patientId}/files`, { method: "POST", body: fd });
        if (r.ok) { const row = (await r.json()) as FileRow; done.push(`${row.name} (${METHOD[row.text_method] ?? row.text_method})`); }
        else failed.push(`${f.name}: ${UPLOAD_ERR[r.status] ?? "uložení se nepodařilo"}`);
      } catch { failed.push(`${f.name}: bez spojení se serverem`); }
    }
    setBusy(null);
    setMsg(failed.length ? { ok: false, text: [done.length ? `Uloženo: ${done.join(", ")}.` : "", ...failed].filter(Boolean).join(" ") }
      : { ok: true, text: `Uloženo do FHIR: ${done.join(", ")}.` });
    if (input.current) input.current.value = "";
    await load();
  }

  async function showText(it: Item) {
    const r = await fetch(`/api/v1/patients/${patientId}/files/${it.id}/text`, { cache: "no-store" }).catch(() => null);
    const body = r?.ok ? await r.text() : "";
    setViewer({ title: `Text: ${it.title}`, body: body || "Ze souboru se nepodařilo vytáhnout text (např. fotka bez textu nebo OCR není k dispozici).", mono: true });
  }
  async function showFhir(it: Item) {
    if (!it.file) { setViewer({ title: `FHIR: ${it.title}`, body: it.fhir ?? "Záznam bez odkazu do FHIR.", mono: true }); return; }
    const r = await fetch(`/api/v1/patients/${patientId}/files/${it.id}/fhir`, { cache: "no-store" }).catch(() => null);
    const json = r?.ok ? await r.json() : null;
    setViewer({ title: `FHIR DocumentReference ${it.id}`, body: json ? JSON.stringify(json, null, 2) : "FHIR záznam se nepodařilo načíst.", mono: true });
  }
  async function toImport(it: Item) {
    setBusy("Připravuji import…"); setMsg(null);
    try {
      const r = await fetch(`/api/v1/patients/${patientId}/files/${it.id}/import`, { method: "POST" });
      if (!r.ok) throw new Error(String(r.status));
      const p = (await r.json()) as { id: string };
      router.push(`/import?id=${encodeURIComponent(p.id)}`);
    } catch { setMsg({ ok: false, text: "Soubor se nepodařilo převést na strukturovaná data. Zkuste ho nahrát v Importu dat s ručně zvoleným typem." }); }
    setBusy(null);
  }

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (data?.items ?? []).filter((i) => (cat === "all" || i.category === cat)
      && (!t || `${i.title} ${i.detail ?? ""} ${i.category_label} ${i.file?.text_preview ?? ""}`.toLowerCase().includes(t)));
  }, [data, cat, q]);

  useEffect(() => {
    if (!viewer) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setViewer(null); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [viewer]);

  return (
    <div className="space-y-6">
      <PageHeader title="Složka pacienta"
        sub="Všechny dokumenty, zprávy, vyšetření, dotazníky, protokoly, objednávky a přílohy z chatu. Nahraný soubor se uloží do FHIR a text se z něj vytáhne." />
      {msg && <p role={msg.ok ? "status" : "alert"} className={`rounded-lg px-4 py-3 text-[15px] font-medium ${msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"}`}>{msg.text}</p>}
      <ErrorBox error={err} />

      <Card title="Nahrát soubor do složky" description="PDF, fotka, sken, Word, text, CSV, JSON, XML nebo HL7, nejvýš 8 MB. Uloží se jako FHIR Binary + DocumentReference.">
        <div
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); void upload(e.dataTransfer.files); }}
          className={`flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-6 text-center transition-colors ${drag ? "border-primary bg-primary-soft" : "border-line bg-surface"}`}>
          <Upload aria-hidden="true" className="size-7 text-primary" />
          <p className="text-[0.95rem] text-muted">Přetáhněte soubory sem, nebo</p>
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg bg-primary px-4 font-semibold text-white shadow-[var(--shadow-brand)] hover:brightness-110">
            Vybrat soubory
            <input ref={input} type="file" multiple className="sr-only" data-testid="folder-upload" disabled={!!busy}
              accept="image/*,application/pdf,.pdf,.doc,.docx,.txt,.csv,.json,.xml,.hl7" onChange={(e) => void upload(e.target.files)} />
          </label>
          {busy && <p aria-live="polite" className="text-[0.9rem] font-semibold text-primary">{busy}</p>}
        </div>
      </Card>

      <Card>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Druh záznamu">
          <button type="button" aria-pressed={cat === "all"} onClick={() => setCat("all")}
            className={`min-h-9 rounded-md px-3 text-[0.88rem] font-semibold ${cat === "all" ? "bg-primary text-white" : "ring-1 ring-inset ring-line hover:bg-primary-soft"}`}>
            Vše {data ? `(${data.items.length})` : ""}
          </button>
          {data && Object.entries(data.categories).filter(([k]) => data.counts[k]).map(([k, label]) => (
            <button key={k} type="button" aria-pressed={cat === k} onClick={() => setCat(k)}
              className={`min-h-9 rounded-md px-3 text-[0.88rem] font-semibold ${cat === k ? "bg-primary text-white" : "ring-1 ring-inset ring-line hover:bg-primary-soft"}`}>
              {label} ({data.counts[k]})
            </button>
          ))}
          <label className="relative ml-auto min-w-56 flex-1 sm:flex-none">
            <span className="sr-only">Hledat ve složce</span>
            <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Hledat v názvech i textu…" autoComplete="off"
              className="h-10 w-full rounded-lg border border-line bg-white pl-9 pr-3 text-[0.95rem]" />
          </label>
        </div>
        {data?.partial.length ? <p className="mt-3 text-[0.88rem] text-warn">Část složky se teď nenačetla: {data.partial.join(", ")}. Zkuste to za chvíli.</p> : null}

        {!data && !err ? <div className="mt-4"><Loading what="Načítám složku…" /></div> : shown.length === 0 ? <div className="mt-4"><Empty>Nic tu není.</Empty></div> : (
          <ul className="mt-4 divide-y divide-line" data-testid="folder-items">
            {shown.map((it) => (
              <li key={`${it.category}-${it.id}`} className="flex flex-wrap items-start gap-x-4 gap-y-2 py-3">
                <span className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary">
                  {it.file ? <KindIcon kind={it.file.kind} /> : <FileText aria-hidden="true" className="size-5" />}
                </span>
                <div className="min-w-0 flex-1 basis-72">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold">
                    {it.href ? <Link href={it.href} className="hover:text-primary hover:underline">{it.title}</Link> : it.title}
                    <Pill tone="neutral">{it.category_label}</Pill>
                    {it.status === "draft" && <Pill tone="warn">koncept</Pill>}
                    {it.file?.text_method === "ocr" && <Pill tone="info">OCR, ověřte</Pill>}
                  </p>
                  <p className="text-[0.88rem] text-muted">
                    {it.date ? czDate(it.date) : "datum chybí"}
                    {it.file ? ` · ${it.file.kind_label} · ${fileSize(it.file.size)} · ${it.file.source_label}${it.file.author ? ` (${it.file.author})` : ""}` : it.detail ? ` · ${it.detail}` : ""}
                  </p>
                  {it.file?.text_preview && <p className="mt-1 line-clamp-2 font-mono text-[0.78rem] leading-snug text-muted">{it.file.text_preview}</p>}
                  {it.fhir && <p className="mt-0.5 font-mono text-[0.72rem] text-muted" translate="no">{it.fhir}</p>}
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-1">
                  {it.download && <a href={it.download} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-[0.88rem] font-semibold text-primary hover:bg-primary-soft"><ExternalLink aria-hidden="true" className="size-4" />Otevřít</a>}
                  {it.download && <a href={`${it.download}?inline=false`} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-[0.88rem] font-semibold text-primary hover:bg-primary-soft"><Download aria-hidden="true" className="size-4" />Stáhnout</a>}
                  {it.file && it.file.text_chars > 0 && <Button size="sm" variant="ghost" onClick={() => void showText(it)}><FileText aria-hidden="true" className="size-4" />Text</Button>}
                  {it.fhir && <Button size="sm" variant="ghost" onClick={() => void showFhir(it)}><Braces aria-hidden="true" className="size-4" />FHIR</Button>}
                  {it.file?.import_kind && (
                    <Button size="sm" variant="secondary" disabled={!!busy} onClick={() => void toImport(it)}>
                      <FileInput aria-hidden="true" className="size-4" />Převést na data ({IMPORT_LABEL[it.file.import_kind] ?? it.file.import_kind})
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {viewer && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto overscroll-contain bg-black/40 p-3 sm:p-8" onMouseDown={(e) => { if (e.target === e.currentTarget) setViewer(null); }}>
          <div role="dialog" aria-modal="true" aria-labelledby="folder-viewer-title" className="w-full max-w-4xl rounded-lg bg-white">
            <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
              <h2 id="folder-viewer-title" className="text-[1.1rem] font-semibold">{viewer.title}</h2>
              <button type="button" onClick={() => setViewer(null)} aria-label="Zavřít" className="inline-flex size-10 items-center justify-center rounded-md hover:bg-surface"><X className="size-5" /></button>
            </div>
            <pre tabIndex={0} className={`max-h-[70vh] overflow-auto whitespace-pre-wrap px-5 py-4 text-[13px] leading-relaxed ${viewer.mono ? "font-mono" : ""}`}>{viewer.body}</pre>
          </div>
        </div>
      )}
    </div>
  );
}
