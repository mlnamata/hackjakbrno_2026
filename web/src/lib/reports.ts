// Zprávy (docs/04 §5.6). Bez backendu: vzorová zpráva S001 (PG) z kontraktu a simulované odeslání.
export type Section = { key: string; title: string; text: string; ai: boolean; edited?: boolean };
export type Table = { key: string; title: string; columns: string[]; rows: (string | number | null)[][] };
export type Report = {
  id: string; patient_id: string; template: string; status: "draft" | "final"; title: string;
  sections: Section[]; tables: Table[]; text_mono: string;
  warnings: { code?: string; text: string; blocking?: boolean }[]; provenance: { sources: string[]; ai_model: string | null };
};

export const MOCK_REPORT_ID = "S001-rep-20261127-01";
const offline = () => process.env.NEXT_PUBLIC_DEMO_OFFLINE === "1";
const json = { "content-type": "application/json" };

export async function getReport(id: string): Promise<{ report: Report | null; sim: boolean }> {
  if (!offline()) {
    try { const r = await fetch(`/api/v1/reports/${id}`, { cache: "no-store" }); if (r.ok) return { report: await r.json(), sim: false }; } catch { /* vzor */ }
  }
  if (id === MOCK_REPORT_ID) return { report: structuredClone((await import("@/mock/report-S001-pg.json")).default) as Report, sim: true };
  return { report: null, sim: true };
}

export async function createReport(patientId: string, template: string): Promise<string | null> {
  if (!offline()) {
    try {
      const r = await fetch("/api/v1/reports", { method: "POST", headers: json, body: JSON.stringify({ patient_id: patientId, template }) });
      if (r.ok) return (await r.json()).id as string;
    } catch { /* vzor */ }
  }
  return patientId === "S001" ? MOCK_REPORT_ID : null;
}

export async function saveSections(r: Report, sim: boolean) {
  if (sim) return;
  await fetch(`/api/v1/reports/${r.id}`, { method: "PUT", headers: json, body: JSON.stringify({ sections: r.sections }) });
}

/** AI návrh sekcí (docs/04 §5.6). Vzorová zpráva bez backendu: jen označí sekce jako návrh (mock). */
export async function aiDraft(r: Report, keys: string[], sim: boolean): Promise<Report> {
  if (sim) {
    return { ...r, sections: r.sections.map((s) => (keys.includes(s.key) ? { ...s, ai: true, edited: false } : s)),
      provenance: { ...r.provenance, ai_model: "mock (bez jazykového modelu, ukázka toku)" } };
  }
  await saveSections(r, false); // rozepsané úpravy lékaře nejdřív uložit, ať je AI nepřepíše starou verzí
  const res = await fetch(`/api/v1/reports/${r.id}/ai-draft`, { method: "POST", headers: json, body: JSON.stringify({ section_keys: keys }) });
  if (!res.ok) throw new Error(res.status === 502 ? "AI teď neodpovídá, text zůstal beze změny." : `HTTP ${res.status}`);
  return res.json();
}

export async function finalize(r: Report, signedBy: string, sim: boolean, confirmIncomplete = false) {
  if (sim) return { status: "final" as const, composition_id: "simulace" };
  const res = await fetch(`/api/v1/reports/${r.id}/finalize`, { method: "POST", headers: json, body: JSON.stringify({ signed_by: signedBy, confirm_incomplete: confirmIncomplete }) });
  if (res.status === 409) throw new Error("Zpráva už je uzavřená.");
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json() as Promise<{ status: "final"; composition_id: string }>;
}

export const EXPORT_FORMATS: [string, string][] = [["pdf", "PDF"], ["text", "Text"], ["fhir", "FHIR"], ["hl7", "HL7"]];
export const exportUrl = (id: string, format: string) => `/api/v1/reports/${id}/export?format=${format}`;

export async function send(r: Report, nis: "nis-a" | "nis-b", sim: boolean) {
  if (sim) return { status: "delivered", nis };
  const res = await fetch(`/api/v1/reports/${r.id}/send`, { method: "POST", headers: json, body: JSON.stringify({ nis }) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json() as Promise<{ status: string; nis: string }>;
}

/** Tabulka zarovnaná mezerami pro neproporcionální písmo (vložení do AMIS). */
export function monoTable(t: Table): string {
  const cell = (v: unknown) => (v === null || v === undefined ? "" : String(v).replace(".", ","));
  const widths = t.columns.map((c, i) => Math.max(c.length, ...t.rows.map((r) => cell(r[i]).length)));
  const line = (cells: string[]) => cells.map((c, i) => (i === 0 ? c.padEnd(widths[i]) : c.padStart(widths[i]))).join("  ").trimEnd();
  return [t.title, line(t.columns), ...t.rows.map((r) => line(r.map(cell)))].join("\n");
}

/** Celý text zprávy z aktuálních sekcí a tabulek (po editaci se přepočítá, ne z uloženého text_mono). */
export function composeMono(r: Report, display: string): string {
  const parts = [r.title, display, ""];
  for (const s of r.sections) {
    parts.push(`${s.title}:`, s.text.trim(), "");
    if (s.key === "vysetreni") for (const t of r.tables) parts.push(monoTable(t), "");
  }
  return parts.join("\n").trimEnd() + "\n";
}
