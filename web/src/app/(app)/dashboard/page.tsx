"use client";

// Dashboard lékaře (issue #34): KPI, worklist varování dle závažnosti, kontroly.
// Data: PatientRow z docs/04 §5.3; worklist se odvozuje z alerts u pacientů.
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  ALERT_TITLE,
  SEVERITY_LABEL,
  buildWorklist,
  daysUntil,
  loadPatients,
  type PatientRow,
  type Severity,
} from "@/lib/patients";

const CHIP: Record<Severity, string> = {
  high: "bg-[#FDECEA] text-[#9B1C12]",
  medium: "bg-[#FFF3DC] text-[#7A4700]",
  low: "bg-[#E8F0F9] text-[#244C75]",
};

type Filter = "all" | Severity;

export default function DashboardPage() {
  const [state, setState] = useState<{ patients: PatientRow[]; source: "api" | "mock" } | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");

  useEffect(() => {
    loadPatients().then(setState);
  }, []);

  const worklist = useMemo(() => (state ? buildWorklist(state.patients) : []), [state]);
  const shown = worklist
    .filter((w) => filter === "all" || w.severity === filter)
    .filter((w) => !query || w.patient.id.toLowerCase().includes(query.toLowerCase()));

  const stats = useMemo(() => {
    if (!state) return null;
    const now = new Date();
    const onPap = state.patients.filter((p) => p.on_pap);
    const good = onPap.filter((p) => p.adherence_category === "good").length;
    const visits = state.patients
      .map((p) => ({ p, d: daysUntil(p.next_visit, now) }))
      .filter((v): v is { p: PatientRow; d: number } => v.d !== null && v.d >= 0 && v.d <= 14)
      .sort((a, b) => a.d - b.d);
    return {
      onPap: onPap.length,
      goodPct: onPap.length ? Math.round((good / onPap.length) * 100) : 0,
      alerts: worklist.length,
      high: worklist.filter((w) => w.severity === "high").length,
      visits,
    };
  }, [state, worklist]);

  const count = (s: Severity) => worklist.filter((w) => w.severity === s).length;

  return (
    <main className="flex flex-col gap-6 p-5 md:p-9">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight">Přehled</h1>
          <p className="mt-1 text-[15px] text-[#4B6468]">
            {stats ? `${stats.high} varování s vysokou závažností` : "Načítám data…"}
            {state?.source === "mock" && " · vzorová data"}
          </p>
        </div>
        <label className="flex h-11 min-w-60 items-center rounded-xl border border-[#D3E0E1] bg-white px-3.5 text-[15px]">
          <span className="sr-only">Hledat pacienta</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Hledat pacienta (S001…)"
            className="w-full bg-transparent outline-none placeholder:text-[#4B6468]"
          />
        </label>
      </header>

      <section aria-label="Klíčové ukazatele" className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
        <Kpi label="Pacienti na PAP" value={stats?.onPap} />
        <Kpi label="Dobrá adherence" value={stats ? `${stats.goodPct} %` : undefined} note="≥ 4 h v ≥ 70 % nocí" />
        <Kpi label="Aktivní varování" value={stats?.alerts} note={stats ? `${stats.high} vysoká` : undefined} tone="text-[#B42318]" />
        <Kpi label="Kontroly do 14 dní" value={stats?.visits.length} />
      </section>

      <div className="flex flex-wrap items-start gap-5">
        <section className="min-w-0 flex-[999_1_520px] rounded-2xl border border-[#DCE7E8] bg-white p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-[19px] font-bold">Worklist varování</h2>
            <div className="flex flex-wrap gap-2 text-sm font-semibold" role="group" aria-label="Filtr závažnosti">
              {(["all", "high", "medium", "low"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  aria-pressed={filter === f}
                  onClick={() => setFilter(f)}
                  className={`h-9 rounded-full px-3.5 ${
                    filter === f ? "bg-[#0B3A40] text-white" : "bg-[#EAF1F1] text-[#10282B] hover:bg-[#DCE9E9]"
                  }`}
                >
                  {f === "all" ? `Vše ${worklist.length}` : `${SEVERITY_LABEL[f]} ${count(f)}`}
                </button>
              ))}
            </div>
          </div>
          <ul>
            {shown.map((w) => (
              <li
                key={`${w.patient.id}-${w.code}`}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[#E5EEEE] py-3.5"
              >
                <span className={`min-w-[74px] rounded-full px-2.5 py-1 text-center text-xs font-bold uppercase ${CHIP[w.severity]}`}>
                  {SEVERITY_LABEL[w.severity]}
                </span>
                <div className="min-w-0 flex-1 basis-56">
                  <div className="text-[15px] font-semibold">{ALERT_TITLE[w.code] ?? w.code}</div>
                  <div className="text-[13px] text-[#4B6468]">
                    {w.patient.display} · {w.text}
                  </div>
                </div>
                <Link
                  href={`/pacienti/${w.patient.id}`}
                  className="inline-flex h-9 items-center rounded-[10px] border border-[#B9CFD1] px-3.5 text-sm font-semibold text-[#0A5B63] hover:bg-[#F2F6F6]"
                >
                  Otevřít
                </Link>
              </li>
            ))}
            {state && shown.length === 0 && (
              <li className="border-t border-[#E5EEEE] py-6 text-[#4B6468]">Žádná varování pro zvolený filtr.</li>
            )}
          </ul>
        </section>

        <aside className="min-w-0 flex-1 basis-80 rounded-2xl border border-[#DCE7E8] bg-white p-5">
          <h2 className="mb-3 text-[19px] font-bold">Nejbližší kontroly</h2>
          <ul>
            {stats?.visits.slice(0, 6).map(({ p, d }) => (
              <li key={p.id} className="flex items-center gap-3.5 border-t border-[#E5EEEE] py-2.5">
                <div className="w-14 shrink-0 rounded-[10px] bg-[#E7F3F4] py-1.5 text-center">
                  <div className="text-lg font-bold text-[#0A5B63]">{d}</div>
                  <div className="text-[11px] font-semibold text-[#4B6468]">{d === 1 ? "den" : "dní"}</div>
                </div>
                <div>
                  <div className="text-[15px] font-semibold">{p.display}</div>
                  <div className="text-[13px] text-[#4B6468]">{p.next_visit}</div>
                </div>
              </li>
            ))}
            {stats && stats.visits.length === 0 && (
              <li className="border-t border-[#E5EEEE] py-4 text-[#4B6468]">V příštích 14 dnech žádná kontrola.</li>
            )}
          </ul>
        </aside>
      </div>
    </main>
  );
}

function Kpi({ label, value, note, tone }: { label: string; value?: string | number; note?: string; tone?: string }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-2xl border border-[#DCE7E8] bg-white px-5 py-4">
      <span className="text-sm font-medium text-[#4B6468]">{label}</span>
      <span className="text-4xl font-bold leading-tight tracking-tight">{value ?? "–"}</span>
      <span className={`min-h-[1.25rem] text-[13px] font-semibold ${tone ?? "text-[#4B6468]"}`}>{note ?? ""}</span>
    </div>
  );
}
