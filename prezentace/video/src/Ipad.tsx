// Video pro iPad 11 na stole u řečníka (2360×1640 na šířku = nativní rozlišení, 60 fps, bez zvuku).
// Porota sedí asi 2 m od tabletu: proto se obrazovky aplikace nefotí (text by měl 4 mm), ale kreslí se tady
// ve stejném vzhledu (písmo Atkinson Hyperlegible, barvy a dlaždice odpovědí 0–3 z tabletu) s obřími nápisy.
// Děj: „Dotazník spavosti“ → 8 otázek ESS (klepnutí, vybraná odpověď) → výška a váha, BMI → velké „Odeslat“.
// Konec (od IPAD_HOLD) je smyčka pulzu o délce IPAD_PERIOD; dlouhé podržení skládá scripts/ipad.sh.
import React from 'react';
import { AbsoluteFill, Img, staticFile, useCurrentFrame } from 'remotion';
import { C, EASE, EASE_OUT, FONT, useFonts } from './theme';
import { ramp } from './kit';

export const IPAD_W = 2360;
export const IPAD_H = 1640;
export const IPAD_FPS = 60;
const s = (sec: number) => Math.round(sec * IPAD_FPS);

const M = 110; // okraj (iPad má zaoblené rohy)
const INNER = IPAD_W - 2 * M;

// ---------- data dotazníku (texty z web/src/lib/ess.ts) ----------
const ITEMS = [
  'Četba vsedě',
  'Sledování televize',
  'Nečinné sezení na veřejném místě',
  'Při hodinové jízdě jako spolujezdec',
  'Při odpoledním ležení, když to okolnosti dovolují',
  'Při hovoru vsedě',
  'Vsedě, v klidu, po jídle bez alkoholu',
  'V automobilu stojícím několik minut v dopravní zácpě',
];
// zkrácené popisky odpovědí (v aplikaci „nikdy bych nedřímal/a…“, „slabá pravděpodobnost dřímoty…“)
const LABELS = ['nikdy', 'slabá', 'střední', 'značná'];
const ANSWERS = [3, 2, 1, 2, 3, 1, 0, 2]; // ESS 14, stejně jako v cinematic videu
const HEIGHT = '168';
const WEIGHT = '85';
/** BMI stejně jako web/src/lib/ess.ts (zaokrouhlení na 1 desetinné místo), česká čárka */
const BMI = (() => { const m = Number(HEIGHT) / 100; return (Math.round((Number(WEIGHT) / (m * m)) * 10) / 10).toString().replace('.', ','); })();

// ---------- časová osa ----------
const TAP_START = s(1.8);           // klepnutí na Začít
const TITLE_MOVE = [s(2.05), s(2.65)] as const; // nadpis odjede do hlavičky
const Q_DUR = [2.1, 1.5, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0].map(s);
const Q_TAP_BEFORE_END = s(0.5);     // vybraná odpověď je vidět 0,5 s
const Q0 = s(2.5);
const Q_AT = Q_DUR.reduce<number[]>((a, d, i) => (a.push(i ? a[i - 1] + Q_DUR[i - 1] : Q0), a), []);
const Q_TAP = Q_AT.map((a, i) => a + Q_DUR[i] - Q_TAP_BEFORE_END);
const BODY = Q_AT[7] + Q_DUR[7];
const B = {
  tapH: BODY + s(0.35), typeH: [0.55, 0.68, 0.81].map((t) => BODY + s(t)),
  tapW: BODY + s(1.1), typeW: [1.3, 1.43].map((t) => BODY + s(t)),
  bmi: BODY + s(1.65), out: BODY + s(2.75),
};
const FINAL = B.out + s(0.15);
export const IPAD_HOLD = FINAL + s(1.0); // od tohoto snímku se jen opakuje pulz
export const IPAD_PERIOD = s(2.0);
export const IPAD_FRAMES = IPAD_HOLD + IPAD_PERIOD;

// ---------- pomocné prvky ----------
const SLIDE = 150;
/** příjezd zprava a odjezd doleva (obsah otázky, krok výšky a váhy) */
const slide = (f: number, at: number, end: number | null, delay = 6) => {
  const kin = ramp(f, at + delay, at + delay + 16, 0, 1, EASE_OUT);
  const kout = end === null ? 0 : ramp(f, end, end + 10, 0, 1, EASE);
  return { opacity: kin * (1 - kout), transform: `translateX(${(1 - kin) * SLIDE - kout * SLIDE}px)` };
};

/** dotyk prstu: kruh se objeví těsně před klepnutím, po puštění se rozplyne kroužek v barvě aplikace */
const Touch: React.FC<{ f: number; at: number; x: number; y: number }> = ({ f, at, x, y }) => {
  const d = f - at;
  if (d < -8 || d > 30) return null;
  const down = ramp(d, -8, 0, 0, 1, EASE_OUT);
  const up = ramp(d, 6, 24, 0, 1, EASE_OUT);
  const R = 92;
  return (
    <>
      <div style={{ position: 'absolute', left: x - R, top: y - R, width: 2 * R, height: 2 * R, borderRadius: '50%',
        background: C.ink, opacity: 0.2 * down * (1 - up), transform: `scale(${0.7 + 0.3 * down})` }} />
      <div style={{ position: 'absolute', left: x - R, top: y - R, width: 2 * R, height: 2 * R, borderRadius: '50%',
        border: `10px solid ${C.primary}`, opacity: d < 6 ? 0 : 0.55 * (1 - up), transform: `scale(${1 + 0.9 * up})` }} />
    </>
  );
};

const Caret: React.FC<{ f: number; on: boolean }> = ({ f, on }) =>
  on ? <span style={{ display: 'inline-block', width: 10, height: 170, marginLeft: 14, background: C.primary, verticalAlign: '-24px',
    opacity: Math.floor(f / 30) % 2 === 0 ? 1 : 0 }} /> : null;

// ---------- scény ----------
const TITLE_PX = 210;
const HEAD_PX = 124;
const HEAD_TOP = 70;

/** nadpis formuláře: na úvodu velký uprostřed, pak zůstane v hlavičce po celé video */
const Title: React.FC<{ f: number }> = ({ f }) => {
  const k = ramp(f, TITLE_MOVE[0], TITLE_MOVE[1], 0, 1, EASE);
  const left = 1180 + (M - 1180) * k;
  const top = 560 + (HEAD_TOP - 560) * k;
  const sc = 1 + (HEAD_PX / TITLE_PX - 1) * k;
  return (
    <div style={{ position: 'absolute', left, top, transformOrigin: '0 0', transform: `translateX(${-50 * (1 - k)}%) scale(${sc})`,
      fontSize: TITLE_PX, lineHeight: 1, fontWeight: 700, color: C.ink, whiteSpace: 'nowrap', letterSpacing: -2 }}>
      Dotazník spavosti
    </div>
  );
};

const START_BTN = { x: 1180 - 560, y: 1080, w: 1120, h: 240 };
const Intro: React.FC<{ f: number }> = ({ f }) => {
  const out = ramp(f, TITLE_MOVE[0], TITLE_MOVE[0] + 14, 0, 1, EASE);
  if (out >= 1) return null;
  const pressed = f >= TAP_START && f < TAP_START + 10;
  return (
    <div style={{ position: 'absolute', inset: 0, opacity: 1 - out, transform: `translateY(${out * 40}px)` }}>
      <Img src={staticFile('brand/logo-horizontal-light.svg')} style={{ position: 'absolute', left: 1180 - 690 / 2, top: 250, width: 690, height: 165 }} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: 830, textAlign: 'center', fontSize: 88, color: C.muted }}>
        8 otázek · asi 1 minuta
      </div>
      <div style={{ position: 'absolute', left: START_BTN.x, top: START_BTN.y, width: START_BTN.w, height: START_BTN.h, borderRadius: 64,
        background: C.primary, opacity: pressed ? 0.8 : 1, color: C.white, fontSize: 128, fontWeight: 700,
        display: 'flex', alignItems: 'center', justifyContent: 'center' }}>Začít</div>
    </div>
  );
};

/** hlavička: počítadlo otázek vpravo a pruh postupu z 8 dílků (plní se při každé odpovědi) */
const Header: React.FC<{ f: number }> = ({ f }) => {
  const k = ramp(f, TITLE_MOVE[1] - 14, TITLE_MOVE[1] + 4, 0, 1, EASE_OUT);
  if (k <= 0) return null;
  let q = 0;
  for (let i = 0; i < 8; i++) if (f >= Q_AT[i]) q = i;
  const counterOut = ramp(f, BODY, BODY + 12, 0, 1, EASE);
  const gap = 22;
  const segW = (INNER - 7 * gap) / 8;
  return (
    <div style={{ position: 'absolute', inset: 0, opacity: k }}>
      <div style={{ position: 'absolute', right: M, top: HEAD_TOP, height: HEAD_PX, display: 'flex', alignItems: 'baseline', gap: 26,
        opacity: 1 - counterOut, whiteSpace: 'nowrap' }}>
        <span style={{ fontSize: 76, color: C.muted, lineHeight: 1 }}>Otázka</span>
        <span style={{ fontSize: HEAD_PX, fontWeight: 700, color: C.primary, lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>{q + 1}/8</span>
      </div>
      {Array.from({ length: 8 }, (_, i) => {
        const fill = ramp(f, Q_TAP[i], Q_TAP[i] + 14, 0, 1, EASE_OUT);
        return (
          <div key={i} style={{ position: 'absolute', left: M + i * (segW + gap), top: 250, width: segW, height: 30, borderRadius: 15, background: C.line, overflow: 'hidden' }}>
            <div style={{ width: `${fill * 100}%`, height: '100%', background: C.primary, borderRadius: 15 }} />
          </div>
        );
      })}
    </div>
  );
};

const TILE_GAP = 44;
const TILE_W = (INNER - 3 * TILE_GAP) / 4;
const TILE_TOP = 860;
const TILE_H = 600;
const tileCenter = (v: number) => ({ x: M + v * (TILE_W + TILE_GAP) + TILE_W / 2, y: TILE_TOP + TILE_H * 0.56 });

const Question: React.FC<{ f: number; i: number }> = ({ f, i }) => {
  const at = Q_AT[i];
  const end = i < 7 ? Q_AT[i + 1] : BODY;
  if (f < at || f > end + 12) return null;
  return (
    <div style={{ position: 'absolute', left: M, right: M, top: 350, fontSize: 136, fontWeight: 700, lineHeight: 1.08, color: C.ink, letterSpacing: -1,
      ...slide(f, at, end, i === 0 ? 0 : 6) }}>
      {ITEMS[i]}
    </div>
  );
};

/** dlaždice 0–3 a podotázka stojí na místě, mění se jen vybraná odpověď (po přechodu na další otázku zhasne) */
const Answers: React.FC<{ f: number }> = ({ f }) => {
  if (f < Q_AT[0] || f > BODY + 12) return null;
  let q = 0;
  for (let i = 0; i < 8; i++) if (f >= Q_AT[i]) q = i;
  const on = (v: number) => {
    let k = 0;
    for (let i = Math.max(0, q - 1); i <= q; i++) {
      if (ANSWERS[i] !== v) continue;
      const end = i < 7 ? Q_AT[i + 1] : BODY + 99;
      k = Math.max(k, ramp(f, Q_TAP[i] + 1, Q_TAP[i] + 5, 0, 1) * (1 - ramp(f, end + 2, end + 10, 0, 1)));
    }
    return k;
  };
  const mix = (a: string, b: string, k: number) => {
    const p = (h: string) => [1, 3, 5].map((j) => parseInt(h.slice(j, j + 2), 16));
    const [x, y] = [p(a), p(b)];
    return `rgb(${x.map((c, j) => Math.round(c + (y[j] - c) * k)).join(',')})`;
  };
  return (
    <div style={{ position: 'absolute', inset: 0, ...slide(f, Q_AT[0], BODY, 0) }}>
      <div style={{ position: 'absolute', left: M, right: M, top: TILE_TOP - 120, fontSize: 66, color: C.muted, lineHeight: 1 }}>
        Jak je pravděpodobné, že byste dřímal/a nebo usnul/a?
      </div>
      {LABELS.map((label, v) => {
        const k = on(v);
        return (
          <div key={v} style={{ position: 'absolute', left: M + v * (TILE_W + TILE_GAP), top: TILE_TOP, width: TILE_W, height: TILE_H, borderRadius: 56,
            background: mix(C.white, C.primary, k), border: `8px solid ${mix(C.line, C.primary, k)}`, color: mix(C.ink, C.white, k),
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
            <span style={{ fontSize: 300, fontWeight: 700, lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>{v}</span>
            <span style={{ fontSize: 84, fontWeight: 600, lineHeight: 1.1 }}>{label}</span>
          </div>
        );
      })}
    </div>
  );
};

const FIELD_W = (INNER - 80) / 2;
const FIELD_TOP = 700;
const FIELD_H = 300;
const fieldCenter = (n: 0 | 1) => ({ x: M + n * (FIELD_W + 80) + FIELD_W * 0.5, y: FIELD_TOP + FIELD_H * 0.55 });
const typed = (f: number, value: string, times: number[]) => value.slice(0, times.filter((t) => f >= t).length);

const Body: React.FC<{ f: number }> = ({ f }) => {
  if (f < BODY || f > B.out + 14) return null;
  const focus = f >= B.tapW ? 1 : f >= B.tapH ? 0 : -1;
  const vals = [typed(f, HEIGHT, B.typeH), typed(f, WEIGHT, B.typeW)];
  const bmi = ramp(f, B.bmi, B.bmi + 16, 0, 1, EASE_OUT);
  return (
    <div style={{ position: 'absolute', inset: 0, ...slide(f, BODY, B.out, 6) }}>
      <div style={{ position: 'absolute', left: M, top: 350, fontSize: 136, fontWeight: 700, lineHeight: 1.08, color: C.ink }}>Výška a váha</div>
      {(['Výška', 'Váha'] as const).map((label, n) => (
        <div key={label} style={{ position: 'absolute', left: M + n * (FIELD_W + 80), top: FIELD_TOP - 130, width: FIELD_W }}>
          <div style={{ fontSize: 84, fontWeight: 600, color: C.ink, lineHeight: 1 }}>{label}</div>
          <div style={{ marginTop: 46, height: FIELD_H, borderRadius: 56, background: C.white, boxSizing: 'border-box',
            border: `${focus === n ? 12 : 8}px solid ${focus === n ? C.primary : C.line}`,
            display: 'flex', alignItems: 'center', padding: '0 70px', whiteSpace: 'nowrap' }}>
            <span style={{ fontSize: 200, fontWeight: 700, color: C.ink, lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>{vals[n]}</span>
            <Caret f={f} on={focus === n} />
            <span style={{ marginLeft: 'auto', fontSize: 110, color: C.muted, lineHeight: 1 }}>{n === 0 ? 'cm' : 'kg'}</span>
          </div>
        </div>
      ))}
      <div style={{ position: 'absolute', left: M, top: 1180, opacity: bmi, transform: `translateY(${(1 - bmi) * 30}px)`,
        display: 'flex', alignItems: 'baseline', gap: 40, whiteSpace: 'nowrap' }}>
        <span style={{ fontSize: 110, color: C.muted, lineHeight: 1 }}>BMI</span>
        <span style={{ fontSize: 200, fontWeight: 700, color: C.ink, lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>{BMI}</span>
        <span style={{ fontSize: 76, color: C.muted, lineHeight: 1 }}>spočítá aplikace</span>
      </div>
    </div>
  );
};

const SEND = { x: 180, y: 530, w: IPAD_W - 360, h: 760 };
const RING = 64;
/** velké Odeslat: nastoupí po vyplnění, pak od něj pravidelně odbíhá obrys (smyčka, bez stínů a glow).
 *  Tlačítko samo stojí: zvětšování celé plochy by každý snímek měnilo půl obrazu a soubor by byl 3× větší. */
const Final: React.FC<{ f: number }> = ({ f }) => {
  if (f < FINAL) return null;
  const kin = ramp(f, FINAL, FINAL + 34, 0, 1, EASE_OUT);
  const kTop = ramp(f, FINAL + 8, FINAL + 30, 0, 1, EASE_OUT);
  const kHint = ramp(f, FINAL + 22, FINAL + 46, 0, 1, EASE_OUT);
  const h = f >= IPAD_HOLD ? (f - IPAD_HOLD) % IPAD_PERIOD : -1;
  const ring = h < 0 ? 1 : ramp(h, 0, IPAD_PERIOD * 0.85, 0, 1, EASE_OUT);
  const sc = 0.88 + 0.12 * kin;
  const out = RING * ring;
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 336, textAlign: 'center', fontSize: 84, color: C.ink, lineHeight: 1,
        opacity: kTop, transform: `translateY(${(1 - kTop) * 24}px)`, whiteSpace: 'nowrap' }}>
        <span style={{ color: C.ok, fontWeight: 700 }}>✓</span>&nbsp; Vyplněno: <b>8 otázek</b> · {HEIGHT} cm · {WEIGHT} kg
      </div>
      {h >= 0 && (
        <div style={{ position: 'absolute', left: SEND.x - out, top: SEND.y - out, width: SEND.w + 2 * out, height: SEND.h + 2 * out,
          borderRadius: 96 + out, border: `12px solid ${C.primary}`, boxSizing: 'border-box', opacity: 0.4 * (1 - ring) }} />
      )}
      <div style={{ position: 'absolute', left: SEND.x, top: SEND.y, width: SEND.w, height: SEND.h, borderRadius: 96, background: C.primary,
        opacity: kin, transform: `scale(${sc})`, color: C.white, fontSize: 420, fontWeight: 700, letterSpacing: -4,
        display: 'flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1 }}>
        Odeslat
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: SEND.y + SEND.h + RING + 40, textAlign: 'center', fontSize: 80, color: C.muted, lineHeight: 1,
        opacity: kHint }}>
        Odpovědi hned uvidí lékař
      </div>
    </div>
  );
};

export const IpadForm: React.FC = () => {
  useFonts();
  const f = useCurrentFrame();
  const tiles = Q_TAP.map((t, i) => ({ t, ...tileCenter(ANSWERS[i]) }));
  return (
    <AbsoluteFill style={{ background: C.surface, fontFamily: FONT, color: C.ink, overflow: 'hidden' }}>
      <Intro f={f} />
      <Header f={f} />
      <Answers f={f} />
      {ITEMS.map((_, i) => <Question key={i} f={f} i={i} />)}
      <Body f={f} />
      <Final f={f} />
      <Title f={f} />
      <Touch f={f} at={TAP_START} x={1180} y={START_BTN.y + START_BTN.h * 0.58} />
      {tiles.map((p, i) => <Touch key={i} f={f} at={p.t} x={p.x} y={p.y} />)}
      <Touch f={f} at={B.tapH} {...fieldCenter(0)} />
      <Touch f={f} at={B.tapW} {...fieldCenter(1)} />
    </AbsoluteFill>
  );
};
