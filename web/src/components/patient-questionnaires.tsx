"use client";

// Dotazníky ve složce pacienta: všechny vyplněné dotazníky (ESS z tabletu / telefonu / aplikace, dotazník před
// kontrolou). Kliknutím se otevře detail s odpovědí na každou otázku. Skóre a interpretaci počítá backend.
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { Card, Empty, Pill } from "@/components/ui";
import { api, fmt } from "@/lib/api";
import { ESS_ANSWERS } from "@/lib/ess";

type Q = {
  id: string; kind: "ess" | "precheck"; title: string; date: string; total: number | null; label: string | null;
  items?: { link_id: string; text: string; value: number | null }[];
  anthropometry?: { height_cm?: number; weight_kg?: number; bmi?: number; neck_cm?: number } | null;
  visit_date?: string | null; problems?: string[]; components?: string[]; note?: string | null;
};

const when = (iso: string) => new Date(iso).toLocaleString("cs-CZ", { day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" });
const tone = (total: number | null) => (total === null ? "neutral" : total > 10 ? "warn" : "ok");

function Detail({ q, onClose }: { q: Q; onClose: () => void }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  const a = q.anthropometry;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-3 sm:p-8" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby="qd-title" data-testid="questionnaire-detail" className="w-full max-w-2xl rounded-lg bg-white p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="qd-title" className="text-[1.15rem] font-semibold">{q.title}</h2>
            <p className="text-[0.92rem] text-muted">{when(q.date)}{q.visit_date ? ` · ke kontrole ${new Date(q.visit_date).toLocaleDateString("cs-CZ")}` : ""}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Zavřít" className="inline-flex size-10 items-center justify-center rounded-md hover:bg-surface"><X className="size-5" /></button>
        </div>
        {q.total !== null && (
          <p className="mt-3 text-[1.05rem]"><strong className="text-[1.6rem] tabular-nums">{q.total}</strong> <span className="text-muted">bodů z 24</span>{q.label && <> · {q.label}</>}</p>
        )}
        {q.items && (
          <table className="mt-3 w-full text-left text-[0.95rem]">
            <thead><tr className="border-b border-line text-[0.75rem] uppercase tracking-wide text-muted"><th className="py-2 pr-3 font-medium">Situace</th><th className="py-2 pr-3 font-medium">Odpověď</th><th className="py-2 text-right font-medium">Body</th></tr></thead>
            <tbody>
              {q.items.map((i, n) => (
                <tr key={i.link_id} className="border-b border-line">
                  <td className="py-2 pr-3">{n + 1}. {i.text}</td>
                  <td className="py-2 pr-3 text-muted">{i.value === null ? "údaj chybí" : ESS_ANSWERS[i.value]?.label}</td>
                  <td className="py-2 text-right font-semibold tabular-nums">{i.value ?? "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {a && (
          <p className="mt-3 text-[0.95rem] text-muted">Ve stejný okamžik: výška {fmt(a.height_cm)} cm, váha {fmt(a.weight_kg)} kg, BMI {fmt(a.bmi)}{a.neck_cm ? `, obvod krku ${fmt(a.neck_cm)} cm` : ""}.</p>
        )}
        {q.kind === "precheck" && (
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-5 gap-y-2 text-[0.95rem]">
            <dt className="text-muted">Potíže s léčbou</dt><dd>{q.problems?.length ? q.problems.join(", ") : "žádné"}</dd>
            <dt className="text-muted">Potřebuje komponenty</dt><dd>{q.components?.length ? q.components.join(", ") : "nic"}</dd>
            {q.note && <><dt className="text-muted">Poznámka</dt><dd>„{q.note}“</dd></>}
          </dl>
        )}
      </div>
    </div>
  );
}

export function PatientQuestionnaires({ patientId }: { patientId: string }) {
  const [rows, setRows] = useState<Q[] | null>(null);
  const [open, setOpen] = useState<Q | null>(null);
  useEffect(() => { api<Q[]>(`/patients/${patientId}/questionnaires`).then(setRows).catch(() => setRows([])); }, [patientId]);

  return (
    <Card title={`Dotazníky${rows?.length ? ` (${rows.length})` : ""}`} description="kliknutím otevřete odpovědi">
      {rows === null ? <p className="text-muted">Načítám…</p> : rows.length === 0 ? <Empty>Pacient zatím nevyplnil žádný dotazník.</Empty> : (
        <ul className="divide-y divide-line" data-testid="patient-questionnaires">
          {rows.map((q) => (
            <li key={q.id}>
              <button type="button" onClick={() => setOpen(q)} className="flex min-h-12 w-full flex-wrap items-center gap-x-4 gap-y-1 py-2.5 text-left hover:bg-primary-soft">
                <span className="w-36 shrink-0 text-[0.9rem] tabular-nums text-muted">{when(q.date)}</span>
                <span className="flex-1 font-semibold">{q.kind === "ess" ? "ESS" : "Před kontrolou"}</span>
                {q.total !== null && <Pill tone={tone(q.total)}>{q.total} b.{q.label ? ` · ${q.label}` : ""}</Pill>}
                <span aria-hidden="true" className="text-primary">›</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && <Detail q={open} onClose={() => setOpen(null)} />}
    </Card>
  );
}
