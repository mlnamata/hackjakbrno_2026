"use client";

// Dotazníky ve složce pacienta: všechny vyplněné dotazníky (ESS z tabletu / telefonu / aplikace, dotazník před
// kontrolou). Kliknutím se otevře detail s odpovědí na každou otázku. Skóre a interpretaci počítá backend.
import { Fragment, useEffect, useState } from "react";
import { X } from "@/components/icons";
import { Card, Empty, Pill } from "@/components/ui";
import { api, fmt } from "@/lib/api";
import { ESS_ANSWERS } from "@/lib/ess";

type Q = {
  id: string; kind: "ess" | "precheck" | "custom"; title: string; date: string; total: number | null; label: string | null;
  items?: { link_id: string; text: string; value: number | null }[];
  anthropometry?: { height_cm?: number; weight_kg?: number; bmi?: number; neck_cm?: number } | null;
  visit_date?: string | null; problems?: string[]; components?: string[]; note?: string | null;
  answers?: { link_id: string; text: string; value: string | null }[]; // vlastní otázky varianty dotazníku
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
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto overscroll-contain bg-black/40 p-3 sm:p-8" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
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
        {q.answers && (
          <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-5 gap-y-2 text-[0.95rem]">
            {q.answers.map((i) => <Fragment key={i.link_id}><dt className="text-muted">{i.text}</dt><dd className="font-semibold">{i.value ?? "údaj chybí"}</dd></Fragment>)}
          </dl>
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

const short = (iso: string) => new Date(iso).toLocaleDateString("cs-CZ", { day: "numeric", month: "numeric", year: "2-digit" });
const cell = (v: number | null | undefined) => (v === null || v === undefined ? "–" : v);
const heat = (v: number | null | undefined) => (v === 3 ? "bg-warn-soft font-semibold" : v === 2 ? "bg-surface" : "");

export function PatientQuestionnaires({ patientId }: { patientId: string }) {
  const [rows, setRows] = useState<Q[] | null>(null);
  const [open, setOpen] = useState<Q | null>(null);
  useEffect(() => { api<Q[]>(`/patients/${patientId}/questionnaires`).then(setRows).catch(() => setRows([])); }, [patientId]);
  const ess = (rows ?? []).filter((q) => q.kind === "ess").slice(0, 6);
  const pre = (rows ?? []).filter((q) => q.kind === "precheck");
  const custom = (rows ?? []).filter((q) => q.kind === "custom");
  const items = ess[0]?.items ?? [];

  return (
    <Card title={`Dotazníky${rows?.length ? ` (${rows.length})` : ""}`} description="body za každou otázku, nejnovější vlevo; kliknutím na datum otevřete detail">
      {rows === null ? <p className="text-muted">Načítám…</p> : rows.length === 0 ? <Empty>Pacient zatím nevyplnil žádný dotazník.</Empty> : (
        <div className="space-y-5" data-testid="patient-questionnaires">
          {ess.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-[0.92rem]">
                <thead>
                  <tr className="border-b border-line">
                    <th scope="col" className="py-2 pr-3 text-left text-[0.75rem] font-medium uppercase tracking-wide text-muted">Epworthská škála (ESS)</th>
                    {ess.map((q) => (
                      <th key={q.id} scope="col" className="px-2 py-1 text-center">
                        <button type="button" onClick={() => setOpen(q)} className="min-h-9 rounded-md px-2 font-semibold tabular-nums text-primary underline underline-offset-2 hover:bg-primary-soft">{short(q.date)}</button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {items.map((it, n) => (
                    <tr key={it.link_id} className="border-b border-line">
                      <th scope="row" className="py-1.5 pr-3 text-left font-normal">{n + 1}. {it.text}</th>
                      {ess.map((q) => { const v = q.items?.find((x) => x.link_id === it.link_id)?.value; return <td key={q.id} className={`px-2 py-1.5 text-center tabular-nums ${heat(v)}`}>{cell(v)}</td>; })}
                    </tr>
                  ))}
                  <tr className="border-b border-line">
                    <th scope="row" className="py-2 pr-3 text-left font-semibold">Celkem (z 24)</th>
                    {ess.map((q) => <td key={q.id} className="px-2 py-2 text-center"><Pill tone={tone(q.total)}>{cell(q.total)}</Pill></td>)}
                  </tr>
                  <tr className="border-b border-line">
                    <th scope="row" className="py-1.5 pr-3 text-left font-normal text-muted">Hodnocení</th>
                    {ess.map((q) => <td key={q.id} className="px-2 py-1.5 text-center text-[0.8rem] leading-tight text-muted">{q.label ?? "–"}</td>)}
                  </tr>
                  <tr>
                    <th scope="row" className="py-1.5 pr-3 text-left font-normal text-muted">Výška / váha / BMI</th>
                    {ess.map((q) => { const a = q.anthropometry; return <td key={q.id} className="px-2 py-1.5 text-center text-[0.8rem] tabular-nums text-muted">{a ? `${fmt(a.height_cm)} / ${fmt(a.weight_kg)} / ${fmt(a.bmi)}` : "–"}</td>; })}
                  </tr>
                </tbody>
              </table>
            </div>
          )}
          {custom.length > 0 && (
            <div>
              <h3 className="mb-1 text-[0.75rem] font-medium uppercase tracking-wide text-muted">Další otázky z tabletu</h3>
              <ul className="divide-y divide-line" data-testid="patient-custom-answers">
                {custom.map((q) => (
                  <li key={q.id} className="grid gap-x-4 gap-y-1 py-2 sm:grid-cols-[7rem_1fr]">
                    <button type="button" onClick={() => setOpen(q)} className="w-fit font-semibold tabular-nums text-primary underline underline-offset-2">{short(q.date)}</button>
                    <span className="text-[0.9rem]"><strong>{q.title}</strong>{" · "}
                      {(q.answers ?? []).slice(0, 3).map((a) => `${a.text} ${a.value ?? "–"}`).join(" · ")}{(q.answers?.length ?? 0) > 3 ? " …" : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {pre.length > 0 && (
            <div>
              <h3 className="mb-1 text-[0.75rem] font-medium uppercase tracking-wide text-muted">Dotazník před kontrolou</h3>
              <ul className="divide-y divide-line">
                {pre.map((q) => (
                  <li key={q.id} className="grid gap-x-4 gap-y-1 py-2 sm:grid-cols-[7rem_5rem_1fr]">
                    <button type="button" onClick={() => setOpen(q)} className="w-fit font-semibold tabular-nums text-primary underline underline-offset-2">{short(q.date)}</button>
                    <span>{q.total !== null ? <Pill tone={tone(q.total)}>ESS {q.total}</Pill> : "–"}</span>
                    <span className="text-[0.9rem]">
                      <span className="text-muted">Potíže:</span> {q.problems?.length ? q.problems.join(", ") : "žádné"} · <span className="text-muted">Komponenty:</span> {q.components?.length ? q.components.join(", ") : "nic"}
                      {q.note && <> · „{q.note}“</>}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
      {open && <Detail q={open} onClose={() => setOpen(null)} />}
    </Card>
  );
}
