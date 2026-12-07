"use client";

// Moje hodnoty (#64): co přístroj naměřil, srozumitelně pro laika. Cíle bere z pravidel varování (backend `targets`).
// Bez sítě se ukážou poslední uložená data.
import { LeakAdvisor } from "@/components/leak-advisor";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Brand } from "@/components/logo";
import { useForceLight } from "@/components/theme-toggle";

type Night = { date: string; usage_h: number | null; ahi: number | null; leak_p95_l_min: number | null; pressure_median_cmh2o: number | null };
type Values = {
  patient_display: string; device: { model: string; mode: string } | null; nights: Night[];
  summary_30d: { pct_ge4h: number; avg_usage_h_all: number; ahi_mean: number | null; leak_p95_l_min: number | null; pressure_median_cmh2o: number | null } | null;
  ess: { date: string; value: number }[]; bmi: { date: string; value: number }[];
  targets: { usage_h: number; adherence_pct: number; ahi_max: number; leak_p95_max: number; ess_normal_max: number };
};

const num = (v: number | null | undefined, d = 1) => (v === null || v === undefined ? "údaj chybí" : v.toLocaleString("cs-CZ", { maximumFractionDigits: d }));
const day = (iso: string) => new Date(iso).toLocaleDateString("cs-CZ", { day: "numeric", month: "numeric" });
const key = (t: string) => `sf-values-${t}`;

function Bars({ nights, goal }: { nights: Night[]; goal: number }) {
  const max = Math.max(goal + 2, ...nights.map((n) => n.usage_h ?? 0));
  const w = 300, h = 120, bw = w / Math.max(nights.length, 1);
  const y = (v: number) => h - (v / max) * h;
  return (
    <svg viewBox={`0 0 ${w} ${h + 16}`} className="mt-3 w-full" role="img" aria-label={`Užívání přístroje za posledních ${nights.length} nocí, cíl ${goal} hodiny`}>
      {nights.map((n, i) => {
        const v = n.usage_h ?? 0;
        return <rect key={n.date} x={i * bw + 1} y={y(v)} width={Math.max(bw - 2, 1)} height={h - y(v)} rx="1.5"
          fill={v >= goal ? "var(--night-full)" : v > 0 ? "var(--warn)" : "var(--night-none)"}><title>{`${day(n.date)}: ${num(n.usage_h)} h`}</title></rect>;
      })}
      <line x1="0" x2={w} y1={y(goal)} y2={y(goal)} stroke="var(--foreground)" strokeDasharray="4 3" strokeWidth="1" />
      <text x={w} y={y(goal) - 3} textAnchor="end" fontSize="10" fill="var(--muted)">cíl {goal} h</text>
      {nights.length > 0 && <>
        <text x="0" y={h + 13} fontSize="10" fill="var(--muted)">{day(nights[0].date)}</text>
        <text x={w} y={h + 13} textAnchor="end" fontSize="10" fill="var(--muted)">{day(nights[nights.length - 1].date)}</text>
      </>}
    </svg>
  );
}

function Tile({ title, value, unit, ok, hint }: { title: string; value: string; unit?: string; ok: boolean | null; hint: string }) {
  return (
    <section className="rounded-2xl border border-line bg-white shadow-[var(--shadow-card)] p-4">
      <h2 className="text-base font-bold">{title}</h2>
      <p className="mt-1 text-3xl font-bold tabular-nums">{value}{unit && value !== "údaj chybí" && <span className="ml-1 text-base font-semibold text-muted">{unit}</span>}</p>
      {ok !== null && <p className={`mt-1 text-[15px] font-semibold ${ok ? "text-ok" : "text-warn"}`}>{ok ? "V pořádku" : "Probereme na kontrole"}</p>}
      <p className="mt-1 text-[15px] leading-snug text-muted">{hint}</p>
    </section>
  );
}

export function MyValues({ token }: { token: string }) {
  useForceLight();
  const [v, setV] = useState<Values | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "cached" | "error">("loading");

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await fetch(`/api/v1/patient-app/${encodeURIComponent(token)}/values`, { cache: "no-store" });
        if (r.ok) { const d = await r.json(); try { localStorage.setItem(key(token), JSON.stringify(d)); } catch { /* bez úložiště */ } if (alive) { setV(d); setState("ok"); } return; }
        if (r.status === 404) { if (alive) setState("error"); return; }
      } catch { /* offline */ }
      let cached: string | null = null;
      try { cached = localStorage.getItem(key(token)); } catch { /* bez úložiště */ }
      if (alive) { if (cached) { setV(JSON.parse(cached)); setState("cached"); } else setState("error"); }
    })();
    return () => { alive = false; };
  }, [token]);

  if (state === "loading") return <main className="mx-auto max-w-md p-8 text-xl text-muted">Načítám…</main>;
  if (!v) return <main className="mx-auto max-w-md p-8 text-xl" role="alert">Hodnoty teď nejde načíst. Zkuste to prosím později.</main>;
  const s = v.summary_30d, t = v.targets;
  const essLast = v.ess.at(-1), bmiLast = v.bmi.at(-1);

  return (
    <div className="min-h-dvh bg-surface">
      <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-4 px-4 pb-6 pt-[max(1.5rem,env(safe-area-inset-top))] text-foreground">
        <header>
          <Link href={`/pacient/${token}`} className="mb-2 flex min-h-11 w-fit items-center text-[17px] font-semibold text-primary">‹ Zpět</Link>
          <Brand sub="Spánková ambulance" />
          <h1 className="mt-4 text-3xl font-bold">Moje hodnoty</h1>
          <p className="mt-1 text-muted">{v.patient_display}{v.device ? ` · ${v.device.model}` : ""}{state === "cached" && " · poslední uložená data"}</p>
        </header>

        <section className="rounded-2xl border border-line bg-white shadow-[var(--shadow-card)] p-4">
          <h2 className="text-base font-bold">Užívání přístroje, posledních {v.nights.length} nocí</h2>
          {v.nights.length ? <Bars nights={v.nights} goal={t.usage_h} /> : <p className="mt-1 text-muted">údaj chybí</p>}
          {s && <p className="mt-2 text-[17px] leading-snug">Průměrně <strong>{num(s.avg_usage_h_all)} h</strong> za noc. Alespoň {t.usage_h} hodiny v <strong>{Math.round(s.pct_ge4h)} %</strong> nocí (cíl {t.adherence_pct} %).</p>}
        </section>

        <div className="grid grid-cols-1 gap-4 min-[400px]:grid-cols-2">
          <Tile title="Zástavy dechu (AHI)" value={num(s?.ahi_mean)} unit="za hodinu" ok={s?.ahi_mean == null ? null : s.ahi_mean <= t.ahi_max}
            hint={`Kolikrát za hodinu se dech zastaví nebo zeslábne. S přístrojem by mělo být do ${t.ahi_max}.`} />
          <Tile title="Únik z masky" value={num(s?.leak_p95_l_min)} unit="l/min" ok={s?.leak_p95_l_min == null ? null : s.leak_p95_l_min <= t.leak_p95_max}
            hint={`Kolik vzduchu uniká kolem masky. Do ${t.leak_p95_max} l/min je v pořádku, víc znamená, že maska netěsní.`} />
          <Tile title="Tlak vzduchu" value={num(s?.pressure_median_cmh2o)} unit="cm H₂O" ok={null}
            hint="Obvyklý tlak, který přístroj během noci dodával. Nastavuje ho lékař." />
          <Tile title="Denní spavost (ESS)" value={essLast ? String(essLast.value) : "údaj chybí"} unit="z 24" ok={essLast ? essLast.value <= t.ess_normal_max : null}
            hint={`Z dotazníku spavosti${essLast ? ` (${new Date(essLast.date).toLocaleDateString("cs-CZ")})` : ""}. Do ${t.ess_normal_max} bodů je běžné.`} />
        </div>

        <LeakAdvisor token={token} leak={s?.leak_p95_l_min} max={t.leak_p95_max} />

        {v.ess.length > 1 && (
          <section className="rounded-2xl border border-line bg-white shadow-[var(--shadow-card)] p-4">
            <h2 className="text-base font-bold">Vývoj denní spavosti</h2>
            <ul className="mt-2 divide-y divide-line">
              {v.ess.slice(-5).reverse().map((e) => <li key={e.date} className="flex justify-between py-2 text-[17px]"><span>{new Date(e.date).toLocaleDateString("cs-CZ")}</span><strong>{e.value} bodů</strong></li>)}
            </ul>
          </section>
        )}
        {bmiLast && <p className="text-[15px] text-muted">BMI {num(bmiLast.value)} (měřeno {new Date(bmiLast.date).toLocaleDateString("cs-CZ")}).</p>}

        <p className="mt-auto text-center text-xs text-muted">Hodnoty jsou z přístroje a dotazníků. Hodnotí je lékař při kontrole, aplikace nenahrazuje lékaře.</p>
      </main>
    </div>
  );
}
