"use client";

// Moduly dlouhodobého sledování (docs/30). Obecná karta pro jakýkoli modul kromě spánku (ten má vlastní obrazovky):
// užívání po dnech, průměry měření za 30 dní, grafy a nálezy podle prahů modulu. Nový modul = žádná změna webu.
import { useEffect, useState } from "react";
import { LineSeries } from "@/components/charts";
import { Card, NightStrip, Pill, alertClass } from "@/components/ui";
import { api, czDate, fmt } from "@/lib/api";

type Metric = { code: string; label: string; unit: string };
type PatientModule = {
  id: string; label: string; description: string; clouds: string[]; metrics: Metric[];
  adherence: { min_hours: number; good_pct: number; source: string; verified: boolean };
  has_data: boolean; since?: string; days?: number; adherence_pct?: number | null; adherence_good?: boolean;
  means?: Record<string, number | null>; series?: ({ date: string } & Record<string, number | null | string>)[];
  findings: { code: string; severity: string; text: string; source: string; verified: boolean }[];
};

export function ModuleCards({ patientId, skip = ["sleep"] }: { patientId: string; skip?: string[] }) {
  const [mods, setMods] = useState<PatientModule[]>([]);
  useEffect(() => {
    api<PatientModule[]>(`/patients/${patientId}/modules`).then(setMods).catch(() => setMods([]));
  }, [patientId]);
  return <>{mods.filter((m) => !skip.includes(m.id)).map((m) => <ModuleCard key={m.id} m={m} />)}</>;
}

function ModuleCard({ m }: { m: PatientModule }) {
  const usage = m.metrics[0];
  const unverified = !m.adherence.verified || m.findings.some((f) => !f.verified);
  return (
    <Card title={<span className="flex flex-wrap items-center gap-2">{m.label}<Pill tone="info">modul</Pill></span>}
      description={`${m.description} Data z cloudu přístroje: ${m.clouds.join(", ")}.`}>
      <div data-testid={`module-${m.id}`}>
        {!m.has_data ? <p className="text-muted">Z cloudu přístroje zatím nepřišla žádná data.</p> : (
          <>
            <dl className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
              <div>
                <dt className="text-[0.8rem] text-muted">Užívání ≥ {fmt(m.adherence.min_hours)} h</dt>
                <dd className={`text-[1.5rem] font-bold ${m.adherence_good ? "text-ok" : "text-warn"}`}>{m.adherence_pct == null ? "–" : `${fmt(m.adherence_pct)} %`}</dd>
              </div>
              {m.metrics.slice(1).map((x) => (
                <div key={x.code}>
                  <dt className="text-[0.8rem] text-muted">{x.label}</dt>
                  <dd className="text-[1.5rem] font-bold tabular-nums">{m.means?.[x.code] == null ? "–" : fmt(m.means[x.code])} <span className="text-[0.85rem] font-normal text-muted">{x.unit}</span></dd>
                </div>
              ))}
            </dl>
            <p className="mt-1 text-[0.8rem] text-muted">Průměr za {m.days} dní od {czDate(m.since)}, cíl užívání {fmt(m.adherence.good_pct)} % dnů.</p>

            {m.findings.length > 0 && (
              <ul className="mt-4 space-y-2" aria-label={`Nálezy modulu ${m.label}`}>
                {m.findings.map((f) => (
                  <li key={f.code} className={`rounded-lg border-l-4 px-4 py-2 ${alertClass(f.severity)}`}>
                    {f.text} <span className="text-[0.8rem] text-muted">({f.verified ? "" : "práh k ověření · "}{f.source})</span>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-4">
              <p className="mb-1 text-[0.85rem] text-muted">{usage.label}, jedno políčko je jeden den</p>
              <NightStrip nights={(m.series ?? []).slice(-30).map((d) => ({ date: d.date, usage_h: (d[usage.code] as number | null | undefined) ?? null }))} />
            </div>
            <div className="mt-4 grid gap-5 md:grid-cols-2">
              {m.metrics.slice(1, 3).map((x) => (
                <LineSeries key={x.code} label={x.label} unit={x.unit}
                  points={(m.series ?? []).filter((d) => typeof d[x.code] === "number").map((d) => ({ date: d.date, value: d[x.code] as number }))} />
              ))}
            </div>
            {unverified && <p className="mt-3 text-[0.8rem] text-muted">Prahy tohoto modulu jsou návrh a před klinickým použitím je musí ověřit odborník.</p>}
          </>
        )}
      </div>
    </Card>
  );
}
