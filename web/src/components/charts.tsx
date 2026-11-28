// Jednoduché přístupné grafy v SVG (bez knihoven): užívání po nocích, časová řada, porovnání před/po.
import { useId } from "react";
import type { Night } from "@/lib/types";

/** Hladká křivka (Catmull-Rom → Bézier) přes body, styl docs/24 §6. */
function smoothPath(pts: [number, number][]): string {
  if (pts.length < 3) return pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
}

export function UsageBars({ nights, threshold = 4 }: { nights: Night[]; threshold?: number }) {
  const uid = useId();
  if (!nights.length) return <p className="text-muted">Bez dat z přístroje.</p>;
  const w = 1000, h = 150, max = 10, bw = w / nights.length;
  const y = (v: number) => h - (Math.min(v, max) / max) * h;
  const ge = nights.filter((n) => (n.usage_h ?? 0) >= threshold).length;
  const gid = `ub-${uid.replace(/:/g, "")}`;
  return (
    <figure>
      <svg viewBox={`0 0 ${w} ${h + 18}`} className="h-auto w-full" role="img"
        aria-label={`Užívání přístroje po nocích: ${ge} z ${nights.length} nocí alespoň ${threshold} hodiny`}>
        <defs>
          <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#5b8cff" /><stop offset="100%" stopColor="#1b36c7" /></linearGradient>
        </defs>
        {[2, 6, 8].map((v) => <line key={v} x1="0" x2={w} y1={y(v)} y2={y(v)} stroke="var(--line)" />)}
        <line x1="0" x2={w} y1={y(threshold)} y2={y(threshold)} stroke="var(--muted)" strokeOpacity=".5" strokeDasharray="4 4" />
        <text x={w - 4} y={y(threshold) - 4} textAnchor="end" fontSize="11" fill="var(--muted)">4 h</text>
        {nights.map((n, i) => {
          const u = n.usage_h ?? 0;
          return (
            <rect key={n.date} x={i * bw + bw * 0.18} width={Math.max(bw * 0.64, 1)} y={u > 0 ? y(u) : h - 3} height={u > 0 ? h - y(u) : 3} rx={Math.min(bw * 0.32, 3)}
              fill={u >= threshold ? `url(#${gid})` : u > 0 ? "var(--night-short)" : "var(--bad)"} opacity={u > 0 ? 1 : 0.6}>
              <title>{`${n.date}: ${u.toLocaleString("cs-CZ", { maximumFractionDigits: 1 })} h`}</title>
            </rect>
          );
        })}
        <text x="0" y={h + 14} fontSize="11" fill="var(--muted)">{nights[0].date}</text>
        <text x={w} y={h + 14} fontSize="11" fill="var(--muted)" textAnchor="end">{nights[nights.length - 1].date}</text>
      </svg>
      <figcaption className="text-sm text-muted">
        {ge} z {nights.length} nocí alespoň 4 hodiny. Sytě modrý sloupec je splněná noc, světlý kratší, červená čárka noc bez přístroje.
      </figcaption>
    </figure>
  );
}

export function LineSeries({ points, unit, label, color = "var(--primary)", refLine }: {
  points: { date: string; value: number }[]; unit: string; label: string; color?: string; refLine?: number;
}) {
  const uid = useId();
  if (points.length === 0) return <p className="text-muted">{label}: údaj chybí.</p>;
  const last0 = points[points.length - 1];
  // méně než 3 měření: graf nemá co říct, ukážeme číslo a kdy bylo naměřeno (bez osamělé tečky)
  if (points.length < 3) {
    return (
      <figure>
        <figcaption className="flex items-baseline justify-between text-[0.9rem] text-muted">
          <span>{label}</span>
          <span className="text-lg font-semibold text-foreground tabular-nums">{last0.value.toLocaleString("cs-CZ", { maximumFractionDigits: 1 })} {unit}</span>
        </figcaption>
        <p className="mt-2 text-sm text-muted">{points.length === 1 ? "Jedno měření" : "Dvě měření"}, poslední {last0.date}
          {refLine !== undefined && <> · {last0.value >= refLine ? "nad" : "pod"} hranicí {refLine}</>}</p>
      </figure>
    );
  }
  const w = 360, h = 110, pad = 6;
  const gid = `ls-${uid.replace(/:/g, "")}`;
  const vals = points.map((p) => p.value).concat(refLine ?? []);
  const lo = Math.min(...vals, 0), hi = Math.max(...vals) || 1;
  const x = (i: number) => (points.length === 1 ? w / 2 : pad + (i / (points.length - 1)) * (w - 2 * pad));
  const y = (v: number) => h - pad - ((v - lo) / (hi - lo || 1)) * (h - 2 * pad);
  const d = smoothPath(points.map((p, i) => [x(i), y(p.value)]));
  const area = `${d} L${x(points.length - 1).toFixed(1)},${h} L${x(0).toFixed(1)},${h} Z`;
  const last = points[points.length - 1];
  return (
    <figure>
      <figcaption className="flex items-baseline justify-between text-[0.9rem] text-muted">
        <span>{label}</span>
        <span className="text-lg font-semibold text-foreground tabular-nums">
          {last.value.toLocaleString("cs-CZ", { maximumFractionDigits: 1 })} {unit}
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${w} ${h}`} className="h-28 w-full" role="img" aria-label={`${label}: poslední hodnota ${last.value} ${unit}`}>
        {refLine !== undefined && <line x1="0" x2={w} y1={y(refLine)} y2={y(refLine)} stroke="var(--muted)" strokeOpacity=".5" strokeDasharray="4 4" />}
        <defs>
          <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity=".28" /><stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={area} fill={`url(#${gid})`} />
        <path d={d} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" />
        {points.map((p, i) => (
          <circle key={i} cx={x(i)} cy={y(p.value)} r={points.length > 30 ? 0 : 3.5} fill="var(--background)" stroke={color} strokeWidth="2">
            <title>{`${p.date}: ${p.value} ${unit}`}</title>
          </circle>
        ))}
      </svg>
    </figure>
  );
}

export function BeforeAfter({ before, after, unit, label }: { before: number | null; after: number | null; unit: string; label: string }) {
  if (before === null && after === null) return null;
  const max = Math.max(before ?? 0, after ?? 0, 1);
  const bar = (v: number | null, cls: string, text: string) => (
    <div className="flex items-center gap-3">
      <span className="w-24 text-[0.9rem] text-muted">{text}</span>
      <div className="h-5 flex-1 rounded bg-surface">
        <div className={`h-5 rounded ${cls}`} style={{ width: `${Math.max(((v ?? 0) / max) * 100, v ? 1.5 : 0)}%` }} />
      </div>
      <span className="w-20 text-right font-semibold tabular-nums">{v === null ? "–" : `${v.toLocaleString("cs-CZ")} ${unit}`}</span>
    </div>
  );
  return (
    <div className="space-y-2" aria-label={`${label}: před ${before ?? "–"}, na léčbě ${after ?? "–"} ${unit}`}>
      <p className="text-[0.9rem] text-muted">{label}</p>
      {bar(before, "bg-[var(--sev-2)]", "diagnostika")}
      {bar(after, "bg-ok", "na léčbě")}
    </div>
  );
}
