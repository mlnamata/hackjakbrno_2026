"use client";

// Kontrola importu (issue #36): nahrání → náhled tabulek a hodnot → varování → potvrzení lékařem.
// Nesoulad v datech se ukazuje lékaři, nic se potichu neopravuje (AGENTS.md §3).
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { Card } from "@/components/ui";
import { KINDS, confirmImport, uploadImport, type ImportPreview } from "@/lib/imports";
import { SimDot } from "@/components/sim-dot";

const WARN: Record<string, string> = {
  high: "border-red-200 bg-red-50 text-red-800",
  medium: "border-amber-200 bg-amber-50 text-amber-900",
  low: "border-sky-200 bg-sky-50 text-sky-800",
};
const EXTRACTION: Record<string, string> = { parser: "Parser", ocr: "OCR", ai: "AI návrh" };

export default function Page() {
  return <Suspense fallback={<p className="text-muted">Načítám…</p>}><ImportPage /></Suspense>;
}

function ImportPage() {
  const params = useSearchParams();
  const fromFolder = params.get("id"); // import založený ze složky pacienta (soubor už je ve FHIR)
  const [kind, setKind] = useState("nox");
  const [state, setState] = useState<{ preview: ImportPreview; sim: boolean } | null>(null);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<"upload" | "confirm" | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!fromFolder) return;
    let alive = true;
    fetch(`/api/v1/imports/${encodeURIComponent(fromFolder)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((preview: ImportPreview) => { if (alive) setState({ preview, sim: false }); })
      .catch(() => { if (alive) setErr("Import ze složky se nepodařilo načíst."); });
    return () => { alive = false; };
  }, [fromFolder]);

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
      setDone(state.sim ? "Import potvrzen." : `Importováno do FHIR (${r.fhir_ids.length} záznamů), Provenance ${r.provenance_id}.`);
      setState(null);
    } catch { setErr("Potvrzení se nepodařilo, data zůstávají v náhledu."); }
    setBusy(null);
  }

  const p = state?.preview;
  const ai = p && p.source.extraction !== "parser";

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="text-[1.85rem] font-bold">Import dat</h1>
        <p className="mt-1 max-w-3xl text-[15px] text-muted">Nahrajte export z diagnostického nebo PAP přístroje. Data se do záznamu zapíšou až po vašem potvrzení.</p>
      </header>

      {done && <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-[15px] font-medium text-emerald-800">{done}</p>}
      {err && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-[15px] font-medium text-red-800">{err}</p>}

      <Card>
        <div className="flex flex-wrap items-end gap-4">
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            Typ zdroje
            <select value={kind} onChange={(e) => setKind(e.target.value)} className="h-11 rounded-lg border border-line bg-white px-3 text-[15px] font-normal">
              {KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
            </select>
          </label>
          <div
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files[0]); }}
            className={`flex min-h-24 flex-1 basis-72 items-center justify-center rounded-lg border-2 border-dashed px-4 text-center text-[15px] ${drag ? "border-primary bg-primary-soft" : "border-line bg-surface"}`}
          >
            <input ref={input} type="file" className="sr-only" id="file" onChange={(e) => pick(e.target.files?.[0])} />
            <label htmlFor="file" className="cursor-pointer font-semibold text-primary">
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
                <p className="mt-1 text-sm text-muted">
                  Pacient <strong className="text-foreground">{p.patient_id ?? "nepřiřazen"}</strong> · párování: {p.match.method === "rc" ? "rodné číslo" : p.match.method === "name_dob" ? "jméno a datum narození" : "ručně"} (jistota {Math.round(p.match.confidence * 100)} %)
                  <SimDot show={state.sim} />
                </p>
              </div>
              <span className={`rounded-full px-3 py-1 text-xs font-bold ${ai ? "bg-ai-soft text-ai" : "bg-primary-soft text-foreground"}`}>{EXTRACTION[p.source.extraction]}</span>
            </div>
            {p.match.confidence < 1 && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Přiřazení pacienta není jisté, ověřte ho před potvrzením.</p>}
            {ai && <p className="mt-3 rounded-lg bg-ai-soft px-3 py-2 text-sm text-ai">Hodnoty navrhla AI. Zkontrolujte je proti zdroji, do záznamu půjdou až po potvrzení.</p>}
          </Card>

          {p.warnings.length > 0 && (
            <section aria-label="Varování" className="flex flex-col gap-3">
              {p.warnings.map((w) => (
                <div key={w.code} role="alert" className={`rounded-lg border px-4 py-3 text-[15px] ${WARN[w.severity]}`}>
                  <strong>{w.code === "tst_mismatch" ? "Nesoulad v datech" : w.code}</strong>: {w.text}
                </div>
              ))}
            </section>
          )}

          <div className="flex flex-wrap items-start gap-5">
            <Card title="Hodnoty (lze opravit)" className="flex-1 basis-72">
              <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3">
                {Object.entries(p.values).map(([k, v]) => (
                  <label key={k} className="flex flex-col gap-1 text-xs font-semibold text-muted">
                    {k}
                    <input
                      inputMode="decimal"
                      value={edits[k] ?? String(v ?? "")}
                      placeholder="údaj chybí"
                      onChange={(e) => setEdits((s) => ({ ...s, [k]: e.target.value }))}
                      className={`h-10 rounded-lg border px-2.5 text-[15px] font-normal text-foreground ${k in edits ? "border-primary bg-primary-soft" : "border-line bg-white"}`}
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
                      <thead><tr className="text-left text-muted">{t.columns.map((c) => <th key={c} className="px-3 py-2 font-semibold">{c}</th>)}</tr></thead>
                      <tbody>{t.rows.map((r, i) => <tr key={i} className="border-t border-line">{r.map((c, j) => <td key={j} className="px-3 py-1.5">{c ?? "–"}</td>)}</tr>)}</tbody>
                    </table>
                  </div>
                </Card>
              ))}
            </div>
          </div>

          <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center justify-end gap-3 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur">
            <span className="mr-auto text-sm text-muted">{Object.keys(edits).length > 0 ? `${Object.keys(edits).length} hodnot upraveno` : "Bez úprav"}</span>
            <button type="button" onClick={() => { setState(null); setEdits({}); }} className="h-11 rounded-lg border border-primary px-5 text-sm font-semibold text-primary hover:bg-white">Zrušit</button>
            <button type="button" disabled={busy !== null} onClick={confirm} className="h-11 rounded-lg bg-primary px-5 text-sm font-semibold text-white hover:opacity-85 disabled:opacity-50">
              {busy === "confirm" ? "Ukládám…" : "Potvrdit a zapsat do záznamu"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
