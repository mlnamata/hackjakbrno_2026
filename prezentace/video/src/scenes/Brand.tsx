// Ručně dělané scény bez snímků aplikace: cold open, titul, kapitolní karta, závěr.
import React from 'react';
import { AbsoluteFill, interpolate } from 'remotion';
import { C, EASE, EASE_OUT, FONT, MONO } from '../theme';
import { NightStrip, ramp } from '../kit';
import { CARD, nightLit } from '../timeline';

// ---------- logo: symbol (EKG vlna + tři hvězdy) se nakreslí ----------
const WAVE = 'M 68 286 L 116 286 L 144 220 L 172 286 L 216 140 L 260 378 L 298 286 L 444 286';
const STARS = [
  'M 344.0 153.0 Q 349.0 173.0 369.0 178.0 Q 349.0 183.0 344.0 203.0 Q 339.0 183.0 319.0 178.0 Q 339.0 173.0 344.0 153.0 Z',
  'M 388.0 131.0 Q 391.5 144.5 405.0 148.0 Q 391.5 151.5 388.0 165.0 Q 384.5 151.5 371.0 148.0 Q 384.5 144.5 388.0 131.0 Z',
  'M 388.0 192.0 Q 391.0 203.0 402.0 206.0 Q 391.0 209.0 388.0 220.0 Q 385.0 209.0 374.0 206.0 Q 385.0 203.0 388.0 192.0 Z',
];
export const Symbol: React.FC<{ f: number; size: number; at?: number }> = ({ f, size, at = 0 }) => {
  const sq = ramp(f, at, at + 22, 0, 1, EASE_OUT);
  const draw = ramp(f, at + 8, at + 50);
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" style={{ opacity: sq, transform: `scale(${0.92 + 0.08 * sq})` }}>
      <rect width="512" height="512" rx="104" fill={C.primary} />
      <path d={WAVE} stroke="#fff" strokeWidth={26} strokeLinecap="round" strokeLinejoin="round" fill="none"
        pathLength={1} strokeDasharray={1} strokeDashoffset={1 - draw} />
      {STARS.map((d, i) => {
        const k = ramp(f, at + 44 + i * 5, at + 58 + i * 5, 0, 1, EASE_OUT);
        const cx = [344, 388, 388][i], cy = [178, 148, 206][i];
        return <path key={i} d={d} fill="#fff" style={{ transformOrigin: `${cx}px ${cy}px`, transform: `scale(${k})` }} />;
      })}
    </svg>
  );
};

const Wordmark: React.FC<{ f: number; at: number; size: number }> = ({ f, at, size }) => {
  const k = ramp(f, at, at + 26, 0, 1, EASE_OUT);
  return (
    <div style={{ overflow: 'hidden', paddingRight: 8 }}>
      <div style={{ fontFamily: FONT, fontWeight: 700, fontSize: size, color: '#fff', letterSpacing: -2, lineHeight: 1,
        transform: `translateX(${(1 - k) * -40}px)`, opacity: k }}>ClinicFlow</div>
    </div>
  );
};

// ---------- titul ----------
export const Title: React.FC<{ f: number; dur: number }> = ({ f, dur }) => {
  const out = ramp(f, dur - 14, dur);
  return (
    <AbsoluteFill style={{ background: C.dark, alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 56, opacity: 1 - out }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 40 }}>
          <Symbol f={f} size={168} at={4} />
          <Wordmark f={f} at={46} size={150} />
        </div>
        <div style={{ fontFamily: FONT, fontSize: 52, fontWeight: 500, color: C.darkPrimary, letterSpacing: 0.5,
          opacity: ramp(f, 84, 104), transform: `translateY(${(1 - ramp(f, 84, 104)) * 10}px)` }}>
          Digitální spánkové centrum
        </div>
        <div style={{ opacity: ramp(f, 104, 124) }}>
          <NightStrip lit={0} f={f} at={0} cell={22} />
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ---------- kapitolní karta (CARD snímků: 30 drží, pak odjede nahoru) ----------
export const ChapterCard: React.FC<{ f: number; n: number; title: string }> = ({ f, n, title }) => {
  if (f > CARD) return null;
  const inn = ramp(f, 0, 10, 0, 1, EASE_OUT);
  const up = ramp(f, CARD - 12, CARD, 0, 1, EASE);
  return (
    <AbsoluteFill style={{ background: C.dark, transform: `translateY(${-up * 1080}px)`, alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 34, opacity: inn, transform: `translateY(${(1 - inn) * 14}px)` }}>
        <div style={{ fontFamily: MONO, fontSize: 40, color: C.darkPrimary, letterSpacing: 4 }}>{String(n).padStart(2, '0')} / 07</div>
        <div style={{ fontFamily: FONT, fontWeight: 700, fontSize: 104, color: '#fff', letterSpacing: -1.5 }}>{title}</div>
        <NightStrip lit={nightLit(n)} prevLit={nightLit(n - 1)} f={f} at={6} cell={18} gap={5} />
      </div>
    </AbsoluteFill>
  );
};

// ---------- závěr ----------
export const Outro: React.FC<{ f: number; dur: number }> = ({ f, dur }) => {
  const stripY = interpolate(ramp(f, 84, 118), [0, 1], [0, 210]);
  const stripS = interpolate(ramp(f, 84, 118), [0, 1], [1.25, 0.8]);
  const fadeOut = ramp(f, dur - 18, dur);
  return (
    <AbsoluteFill style={{ background: C.dark, alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ position: 'absolute', top: 540 - 24, left: 0, right: 0, display: 'flex', justifyContent: 'center',
        transform: `translateY(${stripY}px) scale(${stripS})` }}>
        <NightStrip lit={30} prevLit={nightLit(7)} f={f} at={8} cell={22} />
      </div>
      <div style={{ position: 'absolute', top: 300, left: 0, right: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 34 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 32 }}>
          <Symbol f={f} size={132} at={96} />
          <Wordmark f={f} at={120} size={118} />
        </div>
        <div style={{ fontFamily: FONT, fontSize: 58, fontWeight: 600, color: '#fff', opacity: ramp(f, 150, 170), transform: `translateY(${(1 - ramp(f, 150, 170)) * 10}px)` }}>
          Jeden datový tok pro spánkovou medicínu.
        </div>
      </div>
      <div style={{ position: 'absolute', bottom: 92, left: 0, right: 0, textAlign: 'center', opacity: ramp(f, 196, 216) }}>
        <div style={{ fontFamily: MONO, fontSize: 46, color: C.darkPrimary }}>somnoflow.reachout.cz/demo</div>
        <div style={{ fontFamily: FONT, fontSize: 34, color: '#AFC0E0', marginTop: 18 }}>Hack jak Brno 2026 · výzva Digitální spánkové centrum (FN Brno)</div>
      </div>
      <AbsoluteFill style={{ background: '#000', opacity: fadeOut }} />
    </AbsoluteFill>
  );
};

// ---------- cold open ----------
const ESS_ITEMS = [
  'Při čtení vsedě', 'Při sledování televize', 'Vsedě na veřejném místě', 'Jako spolujezdec v autě',
  'Vleže odpoledne', 'Vsedě při rozhovoru', 'Po obědě bez alkoholu', 'V autě v koloně',
];
const ANSWERS = [3, 2, 1, 2, 3, 1, 0, 2];

const Tick: React.FC<{ k: number }> = ({ k }) => (
  <svg width={46} height={46} viewBox="0 0 46 46" style={{ position: 'absolute', left: -4, top: -6 }}>
    <path d="M7 24 C 12 28, 15 33, 18 37 C 24 24, 31 14, 41 6" fill="none" stroke="#1F3C88" strokeWidth={4.5} strokeLinecap="round"
      pathLength={1} strokeDasharray={1} strokeDashoffset={1 - k} />
  </svg>
);

const Paper: React.FC<{ f: number }> = ({ f }) => (
  <div style={{ width: 860, height: 1100, background: C.paper, borderRadius: 6, padding: '64px 70px', boxSizing: 'border-box', fontFamily: FONT, color: '#1D2433' }}>
    <div style={{ fontSize: 22, letterSpacing: 3, color: '#6A6F7A' }}>SPÁNKOVÁ AMBULANCE · DOTAZNÍK</div>
    <div style={{ fontSize: 46, fontWeight: 700, marginTop: 12 }}>Epworthská škála spavosti</div>
    <div style={{ fontSize: 24, marginTop: 18, color: '#4B5160' }}>Jak pravděpodobné je, že si zdřímnete…   0 nikdy · 3 vysoce</div>
    <div style={{ marginTop: 34, borderTop: '2px solid #C9C4B6' }}>
      {ESS_ITEMS.map((t, i) => {
        const k = ramp(f, 26 + i * 10, 34 + i * 10);
        return (
          <div key={t} style={{ display: 'flex', alignItems: 'center', height: 92, borderBottom: '1px solid #D8D3C5', fontSize: 30 }}>
            <div style={{ flex: 1 }}>{i + 1}. {t}</div>
            {[0, 1, 2, 3].map((v) => (
              <div key={v} style={{ width: 44, height: 44, border: '2px solid #7D7A70', borderRadius: 4, marginLeft: 18, position: 'relative',
                fontSize: 22, color: '#8B887E', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {v}
                {ANSWERS[i] === v ? <Tick k={k} /> : null}
              </div>
            ))}
          </div>
        );
      })}
    </div>
    <div style={{ marginTop: 34, fontSize: 34, display: 'flex', gap: 20, alignItems: 'baseline' }}>
      Celkem:
      <span style={{ fontFamily: "'Segoe Print', 'Comic Sans MS', cursive", fontSize: 48, color: '#1F3C88', opacity: ramp(f, 108, 116) }}>14</span>
    </div>
  </div>
);

const RETYPE = [
  { title: 'Ambulantní karta', at: 128 },
  { title: 'Žádost o vyšetření', at: 156 },
  { title: 'Zpráva do NIS', at: 184 },
];
const typed = (s: string, f: number, at: number, cps = 1.6) => s.slice(0, Math.max(0, Math.floor((f - at) / cps)));

const Form: React.FC<{ f: number; title: string; at: number; idx: number }> = ({ f, title, at, idx }) => {
  const k = ramp(f, at - 10, at + 4, 0, 1, EASE_OUT);
  return (
    <div style={{ width: 640, background: '#1A2538', border: `2px solid ${C.darkLine}`, borderRadius: 10, padding: '22px 28px', opacity: k,
      transform: `translateX(${(1 - k) * 40}px)`, fontFamily: FONT, color: '#E6ECF7' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ fontSize: 30, fontWeight: 700 }}>{title}</div>
        <div style={{ fontFamily: MONO, fontSize: 26, color: '#FFB86B', opacity: ramp(f, at + 18, at + 22) }}>přepis {idx + 1}×</div>
      </div>
      <div style={{ display: 'flex', gap: 18, marginTop: 18 }}>
        {[['ESS', '14', 0], ['BMI', '30,1', 8]].map(([l, v, d]) => (
          <div key={l as string} style={{ flex: 1, border: `2px solid ${C.darkLine}`, borderRadius: 8, padding: '10px 16px', background: C.dark }}>
            <div style={{ fontSize: 22, color: '#8EA0C2' }}>{l}</div>
            <div style={{ fontFamily: MONO, fontSize: 38, minHeight: 46 }}>{typed(v as string, f, at + (d as number))}<span style={{ opacity: f >= at && f < at + 22 && Math.floor(f / 8) % 2 === 0 ? 1 : 0 }}>|</span></div>
          </div>
        ))}
      </div>
    </div>
  );
};

export const ColdOpen: React.FC<{ f: number }> = ({ f }) => {
  // papír na stole: pomalý nájezd, potom ustoupí doleva
  const push = interpolate(f, [0, 120], [0.98, 1.06], { extrapolateRight: 'clamp' });
  const aside = ramp(f, 112, 140);
  const dim = ramp(f, 206, 226);
  const paperIn = ramp(f, 0, 40);
  const big = ramp(f, 214, 236, 0, 1, EASE_OUT);
  const line = ramp(f, 240, 258, 0, 1, EASE_OUT);
  const src = ramp(f, 262, 278);
  const end = ramp(f, 344, 360);
  return (
    <AbsoluteFill style={{ background: C.dark, overflow: 'hidden', perspective: 2200 }}>
      <div style={{ position: 'absolute', inset: 0, opacity: (1 - dim * 0.9) * paperIn }}>
        <div style={{ position: 'absolute', left: 960 - 430, top: 70, transformOrigin: '430px 500px',
          transform: `translateX(${-aside * 520}px) scale(${push * (1 - aside * 0.2)}) rotateX(${24 - aside * 8}deg) rotateZ(${-5 + aside * 2}deg)` }}>
          <Paper f={f} />
        </div>
        <div style={{ position: 'absolute', left: 1160, top: 210, display: 'flex', flexDirection: 'column', gap: 26 }}>
          {RETYPE.map((r, i) => <Form key={r.title} f={f} title={r.title} at={r.at} idx={i} />)}
        </div>
      </div>
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', opacity: 1 - end }}>
        <div style={{ fontFamily: FONT, fontWeight: 700, fontSize: 210, color: '#fff', letterSpacing: -4, opacity: big,
          transform: `translateY(${-70 + (1 - big) * 20}px)`, filter: `blur(${(1 - big) * 8}px)` }}>20 minut.</div>
        <div style={{ position: 'absolute', top: 640, width: 1500, textAlign: 'center', fontFamily: FONT, fontWeight: 600, fontSize: 58, lineHeight: 1.25, color: '#E6ECF7',
          opacity: line, transform: `translateY(${(1 - line) * 12}px)` }}>
          Tolik dnes stojí administrativa jednoho pacienta spánkové ambulance.
        </div>
        <div style={{ position: 'absolute', top: 820, fontFamily: FONT, fontSize: 32, color: '#8EA0C2', opacity: src }}>
          Zdroj: konzultace FN Brno, 27. 11. 2026
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
