"use client";

// Text z fotky nebo skenu od pacienta (OCR, tesseract na Pi) pro personál. Strojově přečtený text je návrh:
// personál ho zkontroluje a upraví, a teprve pak ho uloží do záznamu jako zprávu (FHIR DocumentReference
// s odkazem na původní soubor a meta.security AIAST), nebo soubor převede na strukturovaná data přes Import.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FileInput, ScanText } from "@/components/icons";
import type { Attachment } from "@/components/attachment";
import { AiBadge, Button } from "@/components/ui";
import { ApiError, postJson } from "@/lib/api";

const IMPORT_LABEL: Record<string, string> = { nox: "Nox (PG/PSG)", prismats: "prismaTS / prismaCLOUD", airview: "ResMed AirView", redcap: "REDCap" };
type Ocr = { text: string; method: string; ocr_available: boolean; import_kind: string | null };

export function AttachmentOcr({ patientId, att, me }: { patientId: string; att: Attachment & { id: string; name: string }; me: string }) {
  const router = useRouter();
  const [ocr, setOcr] = useState<Ocr | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const base = `/patients/${patientId}/files/${encodeURIComponent(att.id)}`;

  async function read() {
    setBusy(true); setErr(null);
    try { const r = await postJson<Ocr>(`${base}/ocr`, {}); setOcr(r); setText(r.text); }
    catch (e) { setErr(e instanceof ApiError ? e.message : String(e)); }
    setBusy(false);
  }
  async function save() {
    setBusy(true); setErr(null);
    try {
      const r = await postJson<{ id: string; fhir_id: string }>(`/patients/${patientId}/documents`, {
        title: `Přepis přílohy od pacienta: ${att.name}`.slice(0, 200), date: new Date().toISOString().slice(0, 10),
        text: text.trim(), signed_by: me, ai: true, source_file: att.id });
      setSaved(r.fhir_id);
    } catch (e) {
      setErr(e instanceof ApiError && e.status === 403
        ? "Přepis z OCR je návrh AI: do záznamu ho může potvrdit jen lékař." // AGENTS.md §3
        : e instanceof ApiError ? e.message : String(e));
    }
    setBusy(false);
  }
  async function toData() {
    setBusy(true); setErr(null);
    try { const p = await postJson<{ id: string }>(`${base}/import`, {}); router.push(`/import?id=${encodeURIComponent(p.id)}`); }
    catch (e) { setErr(e instanceof ApiError ? e.message : String(e)); setBusy(false); }
  }

  if (!ocr) return (
    <div className="mt-2">
      <Button size="sm" variant="secondary" disabled={busy} onClick={() => void read()}>
        <span className="inline-flex items-center gap-2" data-testid="ocr-read"><ScanText className="size-4" aria-hidden="true" />{busy ? "Čtu text…" : "Přečíst text (OCR)"}</span>
      </Button>
      {err && <p role="alert" className="mt-1 text-sm text-bad">{err}</p>}
    </div>
  );
  const kind = ocr.import_kind;
  return (
    <div className="mt-2 rounded-md border border-dashed border-ai bg-ai-soft/40 p-3" data-testid="ocr-panel">
      <p className="flex flex-wrap items-center gap-2 text-sm font-semibold"><AiBadge />Strojově přečtený text, před uložením ho zkontrolujte a opravte.</p>
      {!ocr.text && <p className="mt-2 text-sm text-muted">{ocr.ocr_available ? "V příloze se nepodařilo najít text. Můžete ho opsat ručně." : "Čtení textu (OCR) na tomto serveru není k dispozici. Text můžete opsat ručně."}</p>}
      <textarea value={text} onChange={(e) => { setText(e.target.value); setSaved(null); }} rows={6} maxLength={100_000} aria-label="Text z přílohy"
        data-testid="ocr-text" className="mt-2 w-full rounded-md border border-line bg-white p-3 text-[15px]" />
      {saved ? (
        <p role="status" className="mt-2 text-sm font-semibold text-ok" data-testid="ocr-saved">Uloženo do záznamu pacienta ({saved}).</p>
      ) : (
        <div className="mt-2 flex flex-wrap gap-2">
          <Button size="sm" disabled={busy || !text.trim()} onClick={() => void save()}><span data-testid="ocr-save">Uložit do záznamu jako zprávu</span></Button>
          {kind && (
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => void toData()}>
              <span className="inline-flex items-center gap-2"><FileInput className="size-4" aria-hidden="true" />Převést na data ({IMPORT_LABEL[kind] ?? kind})</span>
            </Button>
          )}
        </div>
      )}
      {err && <p role="alert" className="mt-1 text-sm text-bad">{err}</p>}
    </div>
  );
}
