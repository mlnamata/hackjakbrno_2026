"use client";

// Kontrola importu (issue #36): nahrání → náhled tabulek a hodnot → varování → potvrzení lékařem.
// Nesoulad v datech se ukazuje lékaři, nic se potichu neopravuje (AGENTS.md §3).
import { useRef, useState } from "react";
import { Card } from "@/components/ui";
import { KINDS, confirmImport, uploadImport, type ImportPreview } from "@/lib/imports";

const WARN: Record<string, string> = {
  high: "border-[#F2B8B2] bg-[#FDECEA] text-[#7F150D]",
  medium: "border-[#EBCB8B] bg-[#FFF3DC] text-[#6B3F00]",
  low: "border-[#BCD3EA] bg-[#E8F0F9] text-[#1F4468]",
};
const EXTRACTION: Record<string, string> = { parser: "Parser", ocr: "OCR", ai: "AI návrh" };

export default function ImportPage() {
  const [kind, setKind] = useState("nox");
  const [state, setState] = useState<{ preview: ImportPreview; sim: boolean } | null>(null);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<"upload" | "confirm" | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy("upload"); setErr(null); setDone(null); setEdits({});
    try { setState(await uploadImport(file, kind)); } catch { setErr("Soubor se nepodařilo zpracovat."); }
    setBusy(null);
  }

  async function confirm() {
    if (!state) return;
    setBusy("confirm"); setErr(null);
    const changed = Object.fromEntries(Object.entries(edits).map(([k, v]) => [k, Number(v.replace(",", "."))]));
    try {
      const r = await confirmImport(state.preview, changed, state.sim);
      setDone(state.sim ? "Simulace: v ostrém režimu by se data zapsala do FHIR včetně Provenance." : `Importováno do FHIR (${r.fhir_ids.length} záznamů), Provenance ${r.provenance_id}.`);
      setState(null);
    } catch { setErr("Potvrzení se nepodařilo, data zůstávají v náhledu."); }
    setBusy(null);
  }

  const p = state?.preview;
  const ai = p && p.source.extraction !== "parser";

  return (
    <main className="flex flex-col gap-5 p-5 md:p-9">
      <header>
        <h1 className="text-[28px] font-bold tracking-tight">Import dat</h1>
        <p className="mt-1 max-w-3xl text-[15px] text-[#4B6468]">Nahrajte export z diagnostického nebo PAP přístroje. Data se do záznamu zapíšou až po vašem potvrzení.</p>
      </header>

      {done && <p role="status" className="rounded-xl bg-[#E4F3EA] px-4 py-3 text-[15px] font-medium text-[#1B6B3A]">{done}</p>}
      {err && <p role="alert" className="rounded-xl bg-[#FDECEA] px-4 py-3 text-[15px] font-medium text-[#9B1C12]">{err}</p>}

      <Card>
        <div className="flex flex-wrap items-end gap-4">
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            Typ zdroje
            <select value={kind} onChange={(e) => setKind(e.target.value)} className="h-11 rounded-xl border border-[#D3E0E1] bg-white px-3 text-[15px] font-normal">
              {KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
            </select>
          </label>
          <div
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files[0]); }}
            className={`flex min-h-24 flex-1 basis-72 items-center justify-center rounded-xl border-2 border-dashed px-4 text-center text-[15px] ${drag ? "border-[#0E7C86] bg-[#E7F3F4]" : "border-[#B9CFD1] bg-[#F7FAFA]"}`}
          >
            <input ref={input} type="file" className="sr-only" id="file" onChange={(e) => pick(e.target.files?.[0])} />
            <label htmlFor="file" className="cursor-pointer font-semibold text-[#0A5B63]">
              {busy === "upload" ? "Zpracovávám…" : "Vyberte soubor nebo ho přetáhněte sem"}
            </label>
          </div>
        </div>
      </Card>

      {p && state && (
        <>
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-[17px] font-bold">{p.source.filename}</h2>
                <p className="mt-1 text-sm text-[#4B6468]">
                  Pacient <strong className="text-[#10282B]">{p.patient_id ?? "nepřiřazen"}</strong> · párování: {p.match.method === "rc" ? "rodné číslo" : p.match.method === "name_dob" ? "jméno a datum narození" : "ručně"} (jistota {Math.round(p.match.confidence * 100)} %)
                  {state.sim && " · vzorový náhled"}
                </p>
              </div>
              <span className={`rounded-full px-3 py-1 text-xs font-bold ${ai ? "bg-[#EDE9FE] text-[#4C2FB8]" : "bg-[#EAF1F1] text-[#10282B]"}`}>{EXTRACTION[p.source.extraction]}</span>
            </div>
            {p.match.confidence < 1 && <p className="mt-3 rounded-lg bg-[#FFF3DC] px-3 py-2 text-sm text-[#6B3F00]">Přiřazení pacienta není jisté, ověřte ho před potvrzením.</p>}
            {ai && <p className="mt-3 rounded-lg bg-[#EDE9FE] px-3 py-2 text-sm text-[#3B2490]">Hodnoty navrhla AI. Zkontrolujte je proti zdroji, do záznamu půjdou až po potvrzení.</p>}
          </Card>

          {p.warnings.length > 0 && (
            <section aria-label="Varování" className="flex flex-col gap-3">
              {p.warnings.map((w) => (
                <div key={w.code} role="alert" className={`rounded-xl border px-4 py-3 text-[15px] ${WARN[w.severity]}`}>
                  <strong>{w.code === "tst_mismatch" ? "Nesoulad v datech" : w.code}</strong>: {w.text}
                </div>
              ))}
            </section>
          )}

          <div className="flex flex-wrap items-start gap-5">
            <Card title="Hodnoty (lze opravit)" className="flex-1 basis-72">
              <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3">
                {Object.entries(p.values).map(([k, v]) => (
                  <label key={k} className="flex flex-col gap-1 text-xs font-semibold text-[#4B6468]">
                    {k}
                    <input
                      inputMode="decimal"
                      value={edits[k] ?? String(v ?? "")}
                      placeholder="údaj chybí"
                      onChange={(e) => setEdits((s) => ({ ...s, [k]: e.target.value }))}
                      className={`h-10 rounded-lg border px-2.5 text-[15px] font-normal text-[#10282B] ${k in edits ? "border-[#0E7C86] bg-[#E7F3F4]" : "border-[#D3E0E1] bg-white"}`}
                    />
                  </label>
                ))}
              </div>
            </Card>
            <div className="flex min-w-0 flex-[2_1_480px] flex-col gap-5">
              {p.tables.map((t) => (
                <Card key={t.key} title={t.title}>
                  <div tabIndex={0} role="region" aria-label="Tabulka" className="overflow-x-auto">
                    <table className="w-full border-collapse font-mono text-[13px]">
                      <thead><tr className="text-left text-[#4B6468]">{t.columns.map((c) => <th key={c} className="px-3 py-2 font-semibold">{c}</th>)}</tr></thead>
                      <tbody>{t.rows.map((r, i) => <tr key={i} className="border-t border-[#E5EEEE]">{r.map((c, j) => <td key={j} className="px-3 py-1.5">{c ?? "–"}</td>)}</tr>)}</tbody>
                    </table>
                  </div>
                </Card>
              ))}
            </div>
          </div>

          <div className="sticky bottom-0 -mx-5 flex flex-wrap items-center justify-end gap-3 border-t border-[#DCE7E8] bg-[#F2F6F6]/95 px-5 py-3 backdrop-blur md:-mx-9 md:px-9">
            <span className="mr-auto text-sm text-[#4B6468]">{Object.keys(edits).length > 0 ? `${Object.keys(edits).length} hodnot upraveno` : "Bez úprav"}</span>
            <button type="button" onClick={() => { setState(null); setEdits({}); }} className="h-11 rounded-xl border border-[#0B3A40] px-5 text-sm font-semibold text-[#0B3A40] hover:bg-white">Zrušit</button>
            <button type="button" disabled={busy !== null} onClick={confirm} className="h-11 rounded-xl bg-[#0E7C86] px-5 text-sm font-semibold text-white hover:bg-[#0A5B63] disabled:opacity-50">
              {busy === "confirm" ? "Ukládám…" : "Potvrdit a zapsat do záznamu"}
            </button>
          </div>
        </>
      )}
    </main>
  );
}
