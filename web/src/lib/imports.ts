// Importy (docs/04 §5.5): nahrání → ImportPreview → potvrzení lékařem.
// Bez backendu se použije vzorový náhled z kontraktu (označeno v UI).
export type ImportPreview = {
  id: string; kind: string; status: string; patient_id: string | null;
  match: { method: string; confidence: number };
  tables: { key: string; title: string; columns: string[]; rows: (string | number | null)[][] }[];
  values: Record<string, number | string | null>;
  warnings: { code: string; text: string; severity: "high" | "medium" | "low" }[];
  source: { filename: string; extraction: "parser" | "ocr" | "ai" };
};

export const KINDS = [
  { id: "nox", label: "Nox (PG / PSG)" },
  { id: "prismacloud", label: "prismaCLOUD (Löwenstein)" },
  { id: "airview", label: "AirView (ResMed)" },
  { id: "redcap", label: "REDCap CSV" },
  { id: "excel", label: "Excel" },
] as const;

const offline = () => process.env.NEXT_PUBLIC_DEMO_OFFLINE === "1";

export async function uploadImport(file: File, kind: string): Promise<{ preview: ImportPreview; sim: boolean }> {
  if (!offline()) {
    try {
      const fd = new FormData();
      fd.append("file", file); fd.append("kind", kind);
      const r = await fetch("/api/v1/imports", { method: "POST", body: fd });
      if (r.ok) return { preview: await r.json(), sim: false };
    } catch { /* vzorový náhled */ }
  }
  const m = /psg|titrac/i.test(file.name)
    ? await import("@/mock/import-preview-nox-psg-S001.json")
    : await import("@/mock/import-preview-nox-pg-S001.json");
  const preview = structuredClone(m.default) as ImportPreview;
  preview.source = { ...preview.source, filename: file.name };
  return { preview, sim: true };
}

export async function confirmImport(p: ImportPreview, edits: Record<string, unknown>, sim: boolean) {
  if (sim) return { status: "imported", fhir_ids: [] as string[], provenance_id: "simulace" };
  const r = await fetch(`/api/v1/imports/${p.id}/confirm`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ edits }),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json() as Promise<{ status: string; fhir_ids: string[]; provenance_id: string }>;
}
