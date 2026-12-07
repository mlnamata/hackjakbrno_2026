"use client";

// Kontrolní list před návštěvou (#65): jedna stránka na pacienta, kterou lékař nebo sestra projde před kontrolou
// nebo vytiskne (PDF přes tisk prohlížeče). Jen skládá data, která už systém má: adherence, únik, AHI, ESS a dotazníky
// mezi kontrolami, nároky na komponenty, předkontrolní dotazník a poznámky pacienta „Na kontrolu“. Nic nepočítá AI.
import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronLeft, Printer } from "@/components/icons";
import { Button, ErrorBox, Loading, linkButton } from "@/components/ui";
import { api, czDate, fmt } from "@/lib/api";
import { alertLabel } from "@/lib/labels";
import type { PapSummary, PatientDetail } from "@/lib/types";

type Q = { id: string; kind: "ess" | "precheck"; date: string; total: number | null; label: string | null;
  visit_date?: string | null; problems?: string[]; components?: string[]; note?: string | null };
type Note = { id: number; note_date: string; text: string; for_visit: boolean };
type Followup = { enabled: boolean; rounds: { status: string }[]; findings: { code: string; severity: string; text: string }[] };
type Mod = { id: string; label: string; findings: { code: string; text: string }[] };
type Data = { p: PatientDetail; summary: PapSummary | null; qs: Q[]; notes: Note[]; followup: Followup | null; mods: Mod[] };

const ITEM_LABEL: Record<string, string> = { maska: "Maska", filtry: "Filtry", hadice: "Hadice", zvlhcovac: "Zvlhčovač" };

export function VisitChecklist({ patientId }: { patientId: string }) {
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [p, summary, qs, notes, followup, mods] = await Promise.all([
          api<PatientDetail>(`/patients/${patientId}`),
          api<PapSummary>(`/patients/${patientId}/pap/summary?days=30`).catch(() => null),
          api<Q[]>(`/patients/${patientId}/questionnaires`).catch(() => [] as Q[]),
          api<Note[]>(`/patients/${patientId}/notes`).catch(() => [] as Note[]),
          api<Followup>(`/patients/${patientId}/followup`).catch(() => null),
          api<Mod[]>(`/patients/${patientId}/modules`).catch(() => [] as Mod[]),
        ]);
        if (alive) setD({ p, summary, qs, notes, followup, mods });
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => { alive = false; };
  }, [patientId]);

  if (error) return <ErrorBox error={error} />;
  if (!d) return <Loading what="Skládám kontrolní list…" />;
  const { p, summary } = d;
  const precheck = d.qs.find((q) => q.kind === "precheck");
  const ess = d.qs.filter((q) => q.kind === "ess" && q.total != null);
  const forVisit = d.notes.filter((n) => n.for_visit);
  const ent = Object.entries(p.entitlements ?? {});
  const entitled = ent.filter(([, e]) => e.entitled_now);
  // body k projití: každé upozornění, nález a potíž z dotazníku jako řádek se zaškrtávacím polem
  const todo: string[] = [
    ...p.alerts.map((a) => `${alertLabel(a.code)}: ${a.text}`),
    ...(d.followup?.findings ?? []).filter((f) => f.severity !== "info").map((f) => f.text),
    ...d.mods.filter((m) => m.id !== "sleep").flatMap((m) => m.findings.map((f) => `${m.label}: ${f.text}`)),
    ...(precheck?.problems ?? []).map((x) => `Pacient uvádí: ${x}`),
    ...forVisit.map((n) => `Poznámka pacienta: ${n.text}`),
    ...entitled.map(([code]) => `Nárok na komponentu: ${ITEM_LABEL[code] ?? code}`),
  ];

  return (
    <div className="checklist mx-auto max-w-4xl space-y-6 text-[0.95rem]" data-testid="visit-checklist">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <Link href={`/pacienti/${patientId}`} className="inline-flex min-h-10 items-center gap-1 font-semibold text-primary hover:underline"><ChevronLeft aria-hidden="true" className="size-4" />Zpět na pacienta</Link>
        <Button onClick={() => window.print()}><Printer aria-hidden="true" className="size-4" />Tisk / uložit PDF</Button>
      </div>

      <header className="border-b-2 border-foreground pb-3">
        <p className="text-[0.8rem] font-semibold uppercase tracking-wide text-muted">Kontrolní list před návštěvou · spánkové centrum</p>
        <h1 className="text-[1.8rem] font-bold">{p.name ?? p.display}</h1>
        <p className="text-muted">{p.display}{p.rc ? ` · RČ ${p.rc}` : ""}{p.birth_date ? ` · nar. ${czDate(p.birth_date)}` : ""}</p>
        <p className="mt-1">Kontrola: <strong>{p.next_visit ? czDate(p.next_visit) : "termín není naplánovaný"}</strong>
          {p.dg && <> · {p.dg.code} {p.dg.text}</>}</p>
      </header>

      <Section title={`K projití na kontrole (${todo.length})`}>
        {todo.length === 0 ? <p className="text-muted">Bez upozornění a potíží. Běžná kontrola.</p> : (
          <ul className="space-y-1.5" data-testid="checklist-todo">
            {todo.map((t, i) => (
              <li key={i} className="flex gap-2"><span aria-hidden="true" className="mt-0.5 inline-block size-4 shrink-0 rounded-sm border-2 border-foreground/70" />{t}</li>
            ))}
          </ul>
        )}
      </Section>

      <div className="grid gap-6 md:grid-cols-2">
        <Section title="PAP terapie (30 nocí)">
          {summary ? (
            <Dl rows={[
              ["Noci ≥ 4 h", `${fmt(summary.pct_ge4h)} %`], ["Průměr užití", `${fmt(summary.avg_usage_h_all)} h`],
              ["Reziduální AHI", summary.ahi_mean == null ? "údaj chybí" : `${fmt(summary.ahi_mean)} /h`],
              ["Únik P95", summary.leak_p95_l_min == null ? "údaj chybí" : `${fmt(summary.leak_p95_l_min)} L/min`],
              ["Tlak medián", summary.pressure_median_cmh2o == null ? "údaj chybí" : `${fmt(summary.pressure_median_cmh2o)} cm H₂O`],
              ["Signální kód VZP (návrh)", summary.vzp_code.code],
              ["Přístroj", p.device ? `${p.device.manufacturer} ${p.device.model}, ${p.device.mode}, od ${czDate(p.device.issued)}` : "údaj chybí"],
            ]} />
          ) : <p className="text-muted">Pacient zatím nemá PAP přístroj nebo data z něj.</p>}
        </Section>

        <Section title="Denní spavost (ESS)">
          {ess.length === 0 ? <p className="text-muted">Údaj chybí.</p> : (
            <Dl rows={ess.slice(0, 4).map((q) => [czDate(q.date.slice(0, 10)), `${q.total} b.${q.label ? ` (${q.label})` : ""}`])} />
          )}
          {d.followup?.enabled && (
            <p className="mt-2 text-muted">Dotazníky mezi kontrolami: vyplněno {d.followup.rounds.filter((r) => r.status === "answered").length} z {d.followup.rounds.length} kol.</p>
          )}
        </Section>

        <Section title="Dotazník před kontrolou">
          {!precheck ? <p className="text-muted">Pacient ho nevyplnil.</p> : (
            <>
              <p className="text-muted">Vyplněno {czDate(precheck.date.slice(0, 10))}</p>
              <Dl rows={[
                ["Potíže", precheck.problems?.length ? precheck.problems.join(", ") : "žádné"],
                ["Chce vyměnit", precheck.components?.length ? precheck.components.join(", ") : "nic"],
                ...(precheck.note ? [["Poznámka", precheck.note] as [string, string]] : []),
              ]} />
            </>
          )}
        </Section>

        <Section title="Nároky na komponenty">
          {ent.length === 0 ? <p className="text-muted">Bez PAP přístroje.</p> : (
            <ul className="space-y-1.5" data-testid="checklist-entitlements">
              {ent.map(([code, e]) => (
                <li key={code} className="flex flex-wrap items-center justify-between gap-2">
                  <span><strong className="font-semibold">{ITEM_LABEL[code] ?? code}</strong>: {e.entitled_now ? "nárok je" : `nárok od ${czDate(e.due)}`}</span>
                  {e.entitled_now && <Link href={`/pacienti/${patientId}/epoukaz?novy=${code}`} className={`no-print ${linkButton("secondary")}`}>Vystavit poukaz</Link>}
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      {forVisit.length > 0 && (
        <Section title="Poznámky pacienta „Na kontrolu“">
          <ul className="space-y-1.5">{forVisit.map((n) => <li key={n.id}><span className="text-muted">{czDate(n.note_date)}:</span> {n.text}</li>)}</ul>
        </Section>
      )}

      <Section title="Záznam z kontroly">
        <div className="h-32 rounded-md border border-dashed border-line" role="img" aria-label="Místo pro ruční poznámky" />
      </Section>
      <p className="text-[0.8rem] text-muted">Vytvořeno {new Date().toLocaleString("cs-CZ")} ze ClinicFlow. Hodnoty počítá systém podle pravidel v dokumentaci, ne AI.</p>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="break-inside-avoid">
      <h2 className="mb-2 text-[1.05rem] font-bold">{title}</h2>
      {children}
    </section>
  );
}

function Dl({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
      {rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="font-medium">{v}</dd></div>)}
    </dl>
  );
}
