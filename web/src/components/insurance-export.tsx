"use client";

// Export pro pojišťovnu při žádosti o PAP přístroj (docs/25 §5): jedno PDF se zprávou z polygrafie, titrace PSG,
// kontroly PAP, přílohou k žádosti a nočním protokolem. Před stažením ukáže, co je podepsané, co koncept a co chybí.
import { useEffect, useState } from "react";
import { FileDown } from "@/components/icons";
import { StatusDot } from "@/components/ui";
import { api } from "@/lib/api";

type Doc = { key: string; label: string; status: "final" | "draft" | "missing"; warnings: string[] };
const STATUS: Record<Doc["status"], { text: string; tone: "ok" | "warn" | "bad" }> = {
  final: { text: "podepsaná", tone: "ok" }, draft: { text: "koncept", tone: "warn" }, missing: { text: "chybí", tone: "bad" },
};

export function InsuranceExport({ patientId }: { patientId: string }) {
  const [docs, setDocs] = useState<Doc[] | null>(null);
  useEffect(() => {
    api<{ documents: Doc[] }>(`/patients/${patientId}/insurance-export?format=json`).then((m) => setDocs(m.documents)).catch(() => setDocs(null));
  }, [patientId]);
  const warnings = (docs ?? []).flatMap((d) => d.warnings.map((w) => `${d.label}: ${w}`));
  return (
    <div className="mt-4 border-t border-line pt-4" data-testid="insurance-export">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <a href={`/api/v1/patients/${encodeURIComponent(patientId)}/insurance-export`} download
          className="inline-flex min-h-11 items-center gap-2 rounded-md bg-white px-4 text-[0.95rem] font-semibold text-foreground ring-1 ring-inset ring-line hover:bg-surface">
          <FileDown aria-hidden="true" className="size-4" />Export pro pojišťovnu (PDF)
        </a>
        <span className="text-[0.9rem] text-muted">jedno PDF k žádosti o přístroj, identifikaci pacienta doplní NIS</span>
      </div>
      {docs && (
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[0.9rem]" aria-label="Obsah exportu">
          {docs.map((d) => (
            <li key={d.key}><StatusDot tone={STATUS[d.status].tone}>{d.label}: <span className="font-semibold">{STATUS[d.status].text}</span></StatusDot></li>
          ))}
        </ul>
      )}
      {warnings.length > 0 && <p className="mt-2 text-[0.9rem] text-warn">{warnings.join(" ")}</p>}
      {docs?.some((d) => d.status === "draft") && <p className="mt-1 text-[0.85rem] text-muted">Koncepty jsou v PDF označené „nepodepsáno“. Pojišťovna obvykle chce podepsané zprávy: zprávu vytvořte tlačítkem výše a finalizujte.</p>}
    </div>
  );
}
