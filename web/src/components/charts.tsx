// Jednoduché SVG grafy bez závislostí. Barvy nesou význam i tvarem/popiskem (přístupnost).
import type { Night, Obs } from "@/lib/api";

const INK = "#10282B";
const MUTED = "#4B6468";

/** Sloupce užití PAP za noc, čára 4 h = práh adherence (docs/05 §4.3). */
export function UsageBars({ nights }: { nights: Night[] }) {
  const w = 640, h = 150, pad = 22;
  const max = 10;
  const bw = (w - pad) / nights.length;
  const y = (v: number) => h - 18 - (Math.min(v, max) / max) * (h - 28);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" role="img" aria-label={`Užití PAP za posledních ${nights.length} nocí v hodinách, práh 4 hodiny`}>
      {[0, 4, 8].map((t) => (
        <g key={t}>
          <line x1={pad} x2={w} y1={y(t)} y2={y(t)} stroke={t === 4 ? "#0E7C86" : "#DCE7E8"} strokeDasharray={t === 4 ? "5 4" : undefined} />
          <text x={0} y={y(t) + 4} fontSize="11" fill={MUTED}>{t} h</text>
        </g>
      ))}
      {nights.map((n, i) => (
        <rect key={n.date} x={pad + i * bw + 0.5} width={Math.max(bw - 1.5, 1)} y={y(n.usage_h)} height={h - 18 - y(n.usage_h)}
          rx="1.5" fill={n.usage_h >= 4 ? "#0E7C86" : n.usage_h > 0 ? "#E0A33A" : "#B42318"}>
          <title>{`${n.date}: ${n.usage_h} h`}</title>
        </rect>
      ))}
      <text x={pad} y={h - 3} fontSize="11" fill={MUTED}>{nights[0]?.date}</text>
      <text x={w} y={h - 3} fontSize="11" fill={MUTED} textAnchor="end">{nights[nights.length - 1]?.date}</text>
    </svg>
  );
}

/** Heatmapa užívání: týdny ve sloupcích, dny v řádcích. */
export function UsageHeatmap({ nights }: { nights: Night[] }) {
  const cell = 16, gap = 3;
  const first = new Date(nights[0].date);
  const offset = (first.getDay() + 6) % 7; // pondělí = 0
  const cols = Math.ceil((nights.length + offset) / 7);
  const shade = (h: number) => (h >= 6 ? "#0A5B63" : h >= 4 ? "#0E7C86" : h >= 2 ? "#E0A33A" : h > 0 ? "#F0C987" : "#F3D4D0");
  return (
    <svg viewBox={`0 0 ${cols * (cell + gap)} ${7 * (cell + gap)}`} width="100%" preserveAspectRatio="xMinYMid meet" style={{ maxHeight: 170 }} role="img" aria-label="Heatmapa užívání PAP po dnech">
      {nights.map((n, i) => {
        const idx = i + offset;
        return (
          <rect key={n.date} x={Math.floor(idx / 7) * (cell + gap)} y={(idx % 7) * (cell + gap)} width={cell} height={cell} rx="3" fill={shade(n.usage_h)}>
            <title>{`${n.date}: ${n.usage_h} h`}</title>
          </rect>
        );
      })}
    </svg>
  );
}

const SRC_COLOR: Record<string, string> = { PG: "#B42318", PSG: "#5B4BD6", PAP: "#0E7C86" };

/** Vývoj AHI v čase, barva podle zdroje (PG diagnostika → PSG titrace → PAP doma). */
export function AhiChart({ points }: { points: Obs[] }) {
  const w = 640, h = 170, pad = 30;
  const max = Math.max(10, ...points.map((p) => p.value)) * 1.05;
  const x = (i: number) => pad + (i / Math.max(points.length - 1, 1)) * (w - pad - 8);
  const y = (v: number) => h - 22 - (v / max) * (h - 34);
  const line = points.map((p, i) => `${x(i)},${y(p.value)}`).join(" ");
  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${w} ${h}`} width="100%" role="img" aria-label="Vývoj AHI od diagnostiky přes titraci po domácí PAP">
        <line x1={pad} x2={w} y1={y(5)} y2={y(5)} stroke="#0E7C86" strokeDasharray="5 4" />
        <text x={0} y={y(5) + 4} fontSize="11" fill={MUTED}>5</text>
        <line x1={pad} x2={w} y1={h - 22} y2={h - 22} stroke="#DCE7E8" />
        <polyline points={line} fill="none" stroke="#9FB6B9" strokeWidth="1.5" />
        {points.map((p, i) => (
          <g key={p.date + i}>
            <circle cx={x(i)} cy={y(p.value)} r={p.source === "PAP" ? 3.5 : 6} fill={SRC_COLOR[p.source] ?? INK}>
              <title>{`${p.date} · ${p.source}: ${p.value} ${p.unit}`}</title>
            </circle>
            {p.source !== "PAP" && (
              <text x={x(i) + 9} y={y(p.value) - 6} fontSize="12" fontWeight="700" fill={INK}>{p.value}</text>
            )}
          </g>
        ))}
      </svg>
      <figcaption className="mt-1 flex flex-wrap gap-4 text-xs text-[#4B6468]">
        {Object.entries(SRC_COLOR).map(([k, c]) => (
          <span key={k} className="flex items-center gap-1.5"><i className="inline-block size-2.5 rounded-full" style={{ background: c }} />{k === "PAP" ? "PAP doma" : k}</span>
        ))}
      </figcaption>
    </figure>
  );
}
