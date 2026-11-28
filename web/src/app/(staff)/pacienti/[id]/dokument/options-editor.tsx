"use client";

// Nastavení dat bloku v tvorbě dokumentu: období (předvolby i vlastní počet dní), podrobnost a vlastní počet položek.
// Stejná komponenta slouží pro globální nastavení, pro nastavení před vložením i pro každý vložený blok zvlášť.
import { useId, useState } from "react";
import { DAYS_CHOICES, DAYS_MAX, DETAIL_CS, ROWS_MAX, normalizeOptions, type Detail, type DocOptions, type OptionKey } from "@/lib/document-blocks";

const ALL: OptionKey[] = ["days", "detail", "rows"];

export function OptionsEditor({ value, onChange, config = ALL, testId, compact = false }: {
  value: DocOptions; onChange: (o: DocOptions) => void; config?: OptionKey[]; testId?: string; compact?: boolean;
}) {
  const id = useId();
  const set = (patch: Partial<DocOptions>) => onChange(normalizeOptions({ ...value, ...patch }));
  const customDays = !(DAYS_CHOICES as readonly number[]).includes(value.days);
  // rozepsané číslo v poli (může být chvíli prázdné), platná hodnota se propíše hned
  const [daysDraft, setDaysDraft] = useState<string | null>(null);
  const [rowsDraft, setRowsDraft] = useState<string | null>(null);
  const chip = (active: boolean) =>
    `min-h-9 rounded-md px-3 text-[0.88rem] font-semibold transition-colors ${active ? "bg-primary text-white" : "bg-white text-foreground/80 ring-1 ring-inset ring-line hover:bg-primary-soft"}`;
  const numField = "h-9 w-24 rounded-md border border-line bg-white px-2 text-[0.95rem] tabular-nums";

  return (
    <div className={`flex flex-wrap items-start gap-x-6 gap-y-3 ${compact ? "text-[0.9rem]" : ""}`} data-testid={testId}>
      {config.includes("days") && (
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1 text-[0.88rem] font-semibold">Období</legend>
          <div className="flex flex-wrap items-center gap-1.5">
            {DAYS_CHOICES.map((d) => (
              <button key={d} type="button" aria-pressed={value.days === d} onClick={() => { setDaysDraft(null); set({ days: d }); }} className={chip(value.days === d)}>
                {d} dní
              </button>
            ))}
            <label className={`inline-flex items-center gap-1.5 rounded-md px-2 ${customDays ? "bg-primary-soft" : ""}`}>
              <span className="text-[0.85rem] text-muted">vlastní</span>
              <input id={`${id}-days`} type="number" inputMode="numeric" min={1} max={DAYS_MAX} aria-label="Vlastní období ve dnech"
                data-testid={testId ? `${testId}-days` : undefined}
                value={daysDraft ?? String(value.days)}
                onChange={(e) => { setDaysDraft(e.target.value); const n = Number(e.target.value); if (e.target.value && n >= 1) set({ days: n }); }}
                onBlur={() => setDaysDraft(null)} className={numField} />
              <span className="text-[0.85rem] text-muted">dní</span>
            </label>
          </div>
        </fieldset>
      )}
      {config.includes("detail") && (
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1 text-[0.88rem] font-semibold">Podrobnost</legend>
          <div role="radiogroup" aria-label="Podrobnost" className="inline-flex rounded-lg border border-line bg-white p-1">
            {(Object.keys(DETAIL_CS) as Detail[]).map((d) => (
              <button key={d} type="button" role="radio" aria-checked={value.detail === d} onClick={() => set({ detail: d })}
                className={`min-h-8 rounded-md px-3 text-[0.88rem] font-semibold ${value.detail === d ? "bg-primary text-white" : "text-muted hover:text-foreground"}`}>{DETAIL_CS[d]}</button>
            ))}
          </div>
        </fieldset>
      )}
      {config.includes("rows") && (
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1 text-[0.88rem] font-semibold">Počet položek</legend>
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" aria-pressed={value.rows == null} onClick={() => { setRowsDraft(null); set({ rows: null }); }} className={chip(value.rows == null)}>
              podle podrobnosti
            </button>
            <label className={`inline-flex items-center gap-1.5 rounded-md px-2 ${value.rows != null ? "bg-primary-soft" : ""}`}>
              <span className="text-[0.85rem] text-muted">vlastní</span>
              <input type="number" inputMode="numeric" min={1} max={ROWS_MAX} aria-label="Vlastní počet položek"
                data-testid={testId ? `${testId}-rows` : undefined}
                value={rowsDraft ?? (value.rows == null ? "" : String(value.rows))} placeholder="např. 20"
                onChange={(e) => { setRowsDraft(e.target.value); const n = Number(e.target.value); if (e.target.value && n >= 1) set({ rows: n }); }}
                onBlur={() => setRowsDraft(null)} className={numField} />
            </label>
          </div>
        </fieldset>
      )}
    </div>
  );
}
