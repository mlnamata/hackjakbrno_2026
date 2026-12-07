"use client";

// Modul Cukr (náhled): přepínač účelu Spánek / Cukr, pruh času v rozmezích (TIR), denní glykemický profil (AGP)
// a denní průběhy. Grafy v SVG bez knihoven, barvy z tokenů (docs/24), hodnoty vždy i textem.
import { useState, type ReactNode } from "react";
import { Droplet, FlaskConical, Moon } from "@/components/icons";
import { PURPOSES, type Purpose } from "@/lib/purpose";
import { DAYS, LIMITS, PER_DAY, STEP_MIN, agp, dayDate, metrics, type Metrics } from "@/lib/diabetes";

const f1 = (x: number | null | undefined) => (x === null || x === undefined ? "–" : x.toLocaleString("cs-CZ", { maximumFractionDigits: 1 }));

// ---- přepínač účelu ----
const PURPOSE_ICON = { sleep: Moon, sugar: Droplet } as const;

/** Segmentový přepínač Spánek / Cukr (přihlášení, menu aplikace). */
export function PurposeSwitch({ value, onChange, size = "md", label = "Účel aplikace" }: {
  value: Purpose; onChange: (p: Purpose) => void; size?: "md" | "sm"; label?: string;
}) {
  const keys: Purpose[] = ["sleep", "sugar"];
  const move = (dir: 1 | -1) => onChange(keys[(keys.indexOf(value) + dir + keys.length) % keys.length]);
  return (
    <div role="radiogroup" aria-label={label} data-testid="purpose-switch"
      className={`grid grid-cols-2 gap-1 rounded-lg bg-surface p-1 ring-1 ring-inset ring-line ${size === "sm" ? "w-full" : ""}`}
      onKeyDown={(e) => { if (["ArrowRight", "ArrowDown"].includes(e.key)) { e.preventDefault(); move(1); } if (["ArrowLeft", "ArrowUp"].includes(e.key)) { e.preventDefault(); move(-1); } }}>
      {keys.map((k) => {
        const Icon = PURPOSE_ICON[k], on = value === k;
        return (
          <button key={k} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} onClick={() => onChange(k)} data-testid={`purpose-${k}`}
            className={`inline-flex items-center justify-center gap-2 rounded-md font-semibold transition ${size === "sm" ? "min-h-9 px-2 text-[0.9rem]" : "min-h-11 px-3 text-[1rem]"} ${
              on ? "bg-white text-primary shadow-[0_0_0_1px_var(--line)]" : "text-muted hover:text-foreground"}`}>
            <Icon aria-hidden="true" className={size === "sm" ? "size-4" : "size-[18px]"} strokeWidth={2.2} />
            {PURPOSES[k].label}
            {PURPOSES[k].preview && size === "md" && <span className="rounded bg-ai-soft px-1.5 py-px text-[0.72rem] font-semibold uppercase tracking-wide text-ai">náhled</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Pruh nad obsahem: jde o náhled na syntetických datech, ne o hotový modul. */
export function PreviewNotice({ children }: { children?: ReactNode }) {
  return (
    <p className="flex items-start gap-3 rounded-lg border border-dashed border-ai bg-ai-soft px-4 py-3 text-[0.95rem] text-foreground" data-testid="sugar-preview">
      <FlaskConical aria-hidden="true" className="mt-0.5 size-[18px] shrink-0 text-ai" />
      <span>
        <strong className="font-semibold">Náhled modulu Cukr.</strong>{" "}
        {children ?? "Syntetická data ze senzorů glukózy generovaná přímo ve webu, bez napojení na server a NIS. Metriky a cíle podle mezinárodního konsenzu o čase v rozmezí (Battelino 2019), k ověření s diabetologem."}
      </span>
    </p>
  );
}

// ---- čas v rozmezích ----
export const BANDS = [
  { key: "veryHigh", label: "velmi vysoká", range: "> 13,9", color: "var(--color-amber-500)" },
  { key: "high", label: "vysoká", range: "10,1–13,9", color: "var(--color-amber-200)" },
  { key: "inRange", label: "v cílovém rozmezí", range: "3,9–10,0", color: "var(--ok)" },
  { key: "low", label: "nízká", range: "3,0–3,8", color: "var(--color-red-200)" },
  { key: "veryLow", label: "velmi nízká", range: "< 3,0", color: "var(--color-red-800)" },
] as const;

const tirLabel = (m: Metrics) => BANDS.map((b) => `${b.label} ${f1(m[b.key])} %`).join(", ");

/** Vodorovný pruh TIR (od velmi nízké vlevo po velmi vysokou), mezi úseky 2 px mezera. */
export function TirBar({ m, height = 10 }: { m: Metrics; height?: number }) {
  const order = [...BANDS].reverse();
  return (
    <div className="flex w-full gap-[2px] overflow-hidden rounded-[3px]" style={{ height }} role="img" aria-label={`Čas v rozmezích: ${tirLabel(m)}`}>
      {order.map((b) => m[b.key] > 0 && (
        <span key={b.key} title={`${b.label} (${b.range} mmol/l): ${f1(m[b.key])} %`} style={{ width: `${m[b.key]}%`, background: b.color, minWidth: 2 }} />
      ))}
    </div>
  );
}

/** Svislý pruh TIR s popisky a cíli (jako v AGP reportu). */
export function TirColumn({ m, targets }: { m: Metrics; targets: { tir: number; tbr: number; tbr2: number; tar2: number } }) {
  const goal: Partial<Record<(typeof BANDS)[number]["key"], string>> = {
    veryHigh: `cíl < ${targets.tar2} %`, inRange: `cíl > ${targets.tir} %`, veryLow: `cíl < ${targets.tbr2} %`, low: `spolu s velmi nízkou < ${targets.tbr} %`,
  };
  const met: Partial<Record<(typeof BANDS)[number]["key"], boolean>> = {
    veryHigh: m.veryHigh <= targets.tar2, inRange: m.inRange >= targets.tir, veryLow: m.veryLow <= targets.tbr2, low: m.veryLow + m.low <= targets.tbr,
  };
  return (
    <div className="flex gap-4" data-testid="tir-column">
      <div className="flex w-9 shrink-0 flex-col gap-[2px] overflow-hidden rounded-[4px]" style={{ height: 228 }} role="img" aria-label={`Čas v rozmezích: ${tirLabel(m)}`}>
        {BANDS.map((b) => m[b.key] > 0 && <span key={b.key} style={{ flexGrow: m[b.key], flexBasis: 0, minHeight: 3, background: b.color }} />)}
      </div>
      <dl className="flex min-w-0 flex-1 flex-col justify-between gap-1">
        {BANDS.map((b) => (
          <div key={b.key} className="flex items-baseline justify-between gap-3 border-b border-line/70 pb-1 last:border-0">
            <dt className="min-w-0">
              <span className="inline-flex items-center gap-2 text-[0.95rem]"><span aria-hidden="true" className="inline-block size-2.5 rounded-sm" style={{ background: b.color }} />{b.label}</span>
              <span className="block text-[0.8rem] text-muted">{b.range} mmol/l{goal[b.key] ? ` · ${goal[b.key]}` : ""}</span>
            </dt>
            <dd className={`whitespace-nowrap text-[1.15rem] font-bold tabular-nums ${met[b.key] === false ? (b.key === "inRange" || b.key === "veryHigh" ? "text-warn" : "text-bad") : "text-foreground"}`}>
              {f1(m[b.key])} %{met[b.key] === false && <span className="sr-only"> (mimo cíl)</span>}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

// ---- AGP ----
const Y_MAX = 20;
const hhmm = (slot: number) => { const min = slot * STEP_MIN; return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`; };

/** Ambulantní glykemický profil: medián, 25.–75. a 5.–95. percentil přes 14 dní po čtvrthodinách. Najetím ukáže hodnoty. */
export function AgpChart({ values }: { values: (number | null)[] }) {
  const pts = agp(values);
  const [hover, setHover] = useState<number | null>(null);
  if (pts.length < 10) return <p className="text-muted">Málo dat pro denní profil.</p>;
  const W = 1000, H = 300, L = 36, R = 12, T = 10, B = 26;
  const x = (slot: number) => L + (slot / PER_DAY) * (W - L - R);
  const y = (v: number) => T + (1 - Math.min(v, Y_MAX) / Y_MAX) * (H - T - B);
  const area = (lo: "p5" | "p25", hi: "p75" | "p95") =>
    `M${pts.map((p) => `${x(p.slot).toFixed(1)},${y(p[hi]).toFixed(1)}`).join(" L")} L${[...pts].reverse().map((p) => `${x(p.slot).toFixed(1)},${y(p[lo]).toFixed(1)}`).join(" L")} Z`;
  const line = (k: "p50") => `M${pts.map((p) => `${x(p.slot).toFixed(1)},${y(p[k]).toFixed(1)}`).join(" L")}`;
  const hp = hover === null ? null : pts.reduce((a, b) => (Math.abs(b.slot - hover) < Math.abs(a.slot - hover) ? b : a));
  const peak = pts.reduce((a, b) => (b.p50 > a.p50 ? b : a)), trough = pts.reduce((a, b) => (b.p50 < a.p50 ? b : a));
  return (
    <figure className="relative" data-testid="agp">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full touch-none select-none" role="img"
        aria-label={`Denní profil glykémie za ${DAYS} dní: medián nejvýš ${f1(peak.p50)} mmol/l v ${hhmm(peak.slot)}, nejníž ${f1(trough.p50)} mmol/l v ${hhmm(trough.slot)}.`}
        onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); const sx = ((e.clientX - r.left) / r.width) * W; setHover(Math.max(0, Math.min(PER_DAY - 1, Math.round(((sx - L) / (W - L - R)) * PER_DAY)))); }}
        onPointerLeave={() => setHover(null)}>
        <rect x={L} width={W - L - R} y={y(LIMITS.high)} height={y(LIMITS.low) - y(LIMITS.high)} fill="var(--ok-soft)" />
        {[LIMITS.low, LIMITS.high, LIMITS.veryHigh].map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke={v === LIMITS.veryHigh ? "var(--line)" : "var(--ok)"} strokeOpacity={v === LIMITS.veryHigh ? 1 : 0.55} strokeDasharray={v === LIMITS.veryHigh ? "4 4" : undefined} />
            <text x={L - 6} y={y(v) + 4} textAnchor="end" fontSize="12" fill="var(--muted)">{f1(v)}</text>
          </g>
        ))}
        {[0, 3, 6, 9, 12, 15, 18, 21, 24].map((h) => (
          <g key={h}>
            <line x1={x((h * 60) / STEP_MIN)} x2={x((h * 60) / STEP_MIN)} y1={T} y2={H - B} stroke="var(--line)" strokeOpacity={h % 6 ? 0.5 : 1} />
            <text x={x((h * 60) / STEP_MIN)} y={H - 8} textAnchor={h === 0 ? "start" : h === 24 ? "end" : "middle"} fontSize="12" fill="var(--muted)">{`${h}:00`}</text>
          </g>
        ))}
        <path d={area("p5", "p95")} fill="var(--primary)" fillOpacity={0.14} />
        <path d={area("p25", "p75")} fill="var(--primary)" fillOpacity={0.32} />
        <path d={line("p50")} fill="none" stroke="var(--primary)" strokeWidth={2.5} strokeLinejoin="round" />
        {hp && (
          <g pointerEvents="none">
            <line x1={x(hp.slot)} x2={x(hp.slot)} y1={T} y2={H - B} stroke="var(--foreground)" strokeOpacity={0.35} />
            <circle cx={x(hp.slot)} cy={y(hp.p50)} r={5} fill="var(--primary)" stroke="var(--background)" strokeWidth={2} />
          </g>
        )}
      </svg>
      {hp && (
        <div className="pointer-events-none absolute top-2 z-10 w-52 rounded-md border border-line bg-background px-3 py-2 text-[0.85rem] shadow-md"
          // vedle kurzoru (v levé půlce vpravo od něj, v pravé vlevo), ať nezakrývá křivku pod ním
          style={hp.slot < PER_DAY / 2 ? { left: `calc(${(x(hp.slot) / W) * 100}% + 14px)` } : { right: `calc(${100 - (x(hp.slot) / W) * 100}% + 14px)` }}
          data-testid="agp-tooltip">
          <p className="font-semibold">{hhmm(hp.slot)}</p>
          <p className="flex justify-between"><span className="text-muted">medián</span><strong className="tabular-nums">{f1(hp.p50)} mmol/l</strong></p>
          <p className="flex justify-between"><span className="text-muted">25.–75. percentil</span><span className="tabular-nums">{f1(hp.p25)}–{f1(hp.p75)}</span></p>
          <p className="flex justify-between"><span className="text-muted">5.–95. percentil</span><span className="tabular-nums">{f1(hp.p5)}–{f1(hp.p95)}</span></p>
        </div>
      )}
      <figcaption className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-[0.85rem] text-muted">
        <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="inline-block h-[3px] w-5 rounded bg-primary" />medián</span>
        <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="inline-block h-3 w-5 rounded-sm bg-primary/35" />25.–75. percentil</span>
        <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="inline-block h-3 w-5 rounded-sm bg-primary/15" />5.–95. percentil</span>
        <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="inline-block h-3 w-5 rounded-sm bg-ok-soft ring-1 ring-inset ring-ok/50" />cílové rozmezí 3,9–10,0 mmol/l</span>
      </figcaption>
    </figure>
  );
}

// ---- denní průběhy ----
const DOW = ["ne", "po", "út", "st", "čt", "pá", "so"];

/** 14 malých grafů, jeden den = jeden graf (cílové pásmo, výpadky senzoru jako mezera). */
export function DailyStrips({ values }: { values: (number | null)[] }) {
  const W = 240, H = 84, LO = 2, HI = 18;
  const y = (v: number) => 3 + (1 - (Math.min(Math.max(v, LO), HI) - LO) / (HI - LO)) * (H - 6);
  return (
    <ol className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7" data-testid="daily-strips">
      {Array.from({ length: DAYS }, (_, d) => {
        const day = values.slice(d * PER_DAY, (d + 1) * PER_DAY), m = metrics(day), dt = dayDate(d);
        const label = `${DOW[dt.getDay()]} ${dt.getDate()}. ${dt.getMonth() + 1}.`;
        let path = "", pen = false;
        day.forEach((v, i) => {
          if (v === null) { pen = false; return; }
          path += `${pen ? "L" : "M"}${((i / (PER_DAY - 1)) * W).toFixed(1)},${y(v).toFixed(1)} `;
          pen = true;
        });
        const lows = day.flatMap((v, i) => (v !== null && v < LIMITS.low ? [i] : []));
        return (
          <li key={d} className="rounded-md border border-line bg-white p-2">
            <p className="flex items-baseline justify-between gap-1 whitespace-nowrap text-[0.8rem]">
              <span className="font-semibold">{label}</span>
              <span className="tabular-nums text-muted" title="čas v cílovém rozmezí">{m.coverage < 1 ? "bez dat" : `${Math.round(m.inRange)} %`}</span>
            </p>
            <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 h-auto w-full" role="img"
              aria-label={m.coverage < 1 ? `${label}: senzor neposlal data` : `${label}: v cílovém rozmezí ${f1(m.inRange)} % času, senzor nošen ${f1(m.coverage)} % dne`}>
              <rect x={0} width={W} y={y(LIMITS.high)} height={y(LIMITS.low) - y(LIMITS.high)} fill="var(--ok-soft)" />
              {m.coverage < 1 ? <text x={W / 2} y={H / 2 + 4} textAnchor="middle" fontSize="13" fill="var(--muted)">senzor neposlal data</text>
                : <path d={path} fill="none" stroke="var(--primary)" strokeWidth={1.6} strokeLinejoin="round" />}
              {lows.map((i) => <circle key={i} cx={(i / (PER_DAY - 1)) * W} cy={y(day[i] as number)} r={2.6} fill="var(--bad)" />)}
            </svg>
          </li>
        );
      })}
    </ol>
  );
}
