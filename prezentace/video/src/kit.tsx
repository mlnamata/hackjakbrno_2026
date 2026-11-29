import React from 'react';
import { AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { C, EASE, EASE_OUT, FONT, MONO } from './theme';
import layoutJson from '../public/cap/layout.json';

export type Box = { x: number; y: number; w: number; h: number };
type Layout = Record<string, { w: number; h: number; boxes: Record<string, Box> }>;
export const LAYOUT = layoutJson as Layout;
export const box = (id: string, name: string): Box => {
  const b = LAYOUT[id]?.boxes[name];
  if (!b) throw new Error(`layout ${id}.${name} chybí`);
  return b;
};
export const pageH = (id: string) => LAYOUT[id]?.h ?? 1080;

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
export const ramp = (f: number, a: number, b: number, from = 0, to = 1, ease = EASE) =>
  interpolate(f, [a, b], [from, to], { ...clamp, easing: ease });

// ---------- kamera nad „světem“ (světové px = obrazovkové px při z = 1) ----------
export type CamKey = { f: number; x: number; y: number; z: number; rx?: number; ry?: number };
export type Cam = { x: number; y: number; z: number; rx: number; ry: number };
export const camAt = (keys: CamKey[], f: number): Cam => {
  let a = keys[0], b = keys[keys.length - 1];
  if (f <= a.f) b = a;
  for (let i = 0; i < keys.length - 1; i++) if (f >= keys[i].f && f <= keys[i + 1].f) { a = keys[i]; b = keys[i + 1]; break; }
  if (f >= keys[keys.length - 1].f) a = b;
  const t = a.f === b.f ? 1 : interpolate(f, [a.f, b.f], [0, 1], { ...clamp, easing: EASE });
  const l = (p: number, q: number) => p + (q - p) * t;
  // zoom interpolujeme v log prostoru, aby přiblížení působilo rovnoměrně
  const z = Math.exp(l(Math.log(a.z), Math.log(b.z)));
  return { x: l(a.x, b.x), y: l(a.y, b.y), z, rx: l(a.rx ?? 0, b.rx ?? 0), ry: l(a.ry ?? 0, b.ry ?? 0) };
};
/** Velikost výstupu: 1920×1080 pro video, 1120×940 pro klipy do decku (nastaví kompozice před vykreslením). */
export const VIEW = { w: 1920, h: 1080 };
export const setView = (w: number, h: number) => { VIEW.w = w; VIEW.h = h; };
export const toScreen = (c: Cam, wx: number, wy: number) => ({ x: VIEW.w / 2 + (wx - c.x) * c.z, y: VIEW.h / 2 + (wy - c.y) * c.z });

export const World: React.FC<{ cam: Cam; bg?: string; children: React.ReactNode }> = ({ cam, bg = C.primarySoft, children }) => {
  const tilt = Math.abs(cam.rx) > 0.01 || Math.abs(cam.ry) > 0.01;
  return (
    <AbsoluteFill style={{ background: bg, overflow: 'hidden', perspective: tilt ? 2400 : undefined }}>
      {/* náklon kolem středu obrazu, zoom a posun od levého horního rohu (toScreen počítá stejně) */}
      <div style={{ position: 'absolute', left: 0, top: 0, width: VIEW.w, height: VIEW.h, transformOrigin: `${VIEW.w / 2}px ${VIEW.h / 2}px`,
        transform: tilt ? `rotateX(${cam.rx}deg) rotateY(${cam.ry}deg)` : undefined }}>
        <div style={{ position: 'absolute', left: 0, top: 0, width: VIEW.w, height: VIEW.h, transformOrigin: '0 0',
          transform: `translate(${VIEW.w / 2 - cam.x * cam.z}px, ${VIEW.h / 2 - cam.y * cam.z}px) scale(${cam.z})` }}>{children}</div>
      </div>
    </AbsoluteFill>
  );
};

// ---------- obrazovka se stavy aplikace (prolínání 6 f, volitelný scroll) ----------
export type State = { id: string; at: number; sy?: number }; // at = začátek stavu (prolnutí 6 f), sy = pevný scroll tohoto snímku
export type ScrollKey = { f: number; y: number };
export const scrollAt = (keys: ScrollKey[] | undefined, f: number) => {
  if (!keys?.length) return 0;
  return interpolate(f, keys.map((k) => k.f), keys.map((k) => k.y), { ...clamp, easing: EASE });
};
/** Stavy aplikace přes sebe: nový stav se prolne přes starý (xfade snímků). Scroll platí jen pro snímky delší než obrazovka. */
export const Screens: React.FC<{ states: State[]; f: number; cssH: number; scroll?: ScrollKey[]; xfade?: number }> = ({ states, f, cssH, scroll, xfade = 6 }) => {
  const sy = scrollAt(scroll, f);
  let cur = 0;
  states.forEach((s, i) => { if (f >= s.at) cur = i; });
  const show = cur > 0 && f < states[cur].at + xfade ? [cur - 1, cur] : [cur];
  return (
    <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', background: C.surface }}>
      {show.map((i) => {
        const s = states[i];
        const w = LAYOUT[s.id]?.w ?? 1920, h = pageH(s.id);
        return (
          <Img key={s.id} src={staticFile(`cap/${s.id}.png`)} style={{
            position: 'absolute', left: 0, top: s.sy !== undefined ? -s.sy : h > cssH ? -sy : 0, width: w, height: h,
            opacity: show.length > 1 && i === cur ? ramp(f, s.at, s.at + xfade) : 1,
          }} />
        );
      })}
    </div>
  );
};

// ---------- rámy zařízení (inkoustový rámeček, bez stínu) ----------
export type Device = { x: number; y: number; w: number; cssW: number; cssH: number }; // w = šířka obrazovky ve světě
export const devScale = (d: Device) => d.w / d.cssW;
export const devH = (d: Device) => d.cssH * devScale(d);
/** bod stránky (CSS px, už po odečtení scrollu) → svět */
export const pageToWorld = (d: Device, px: number, py: number) => ({ x: d.x + px * devScale(d), y: d.y + py * devScale(d) });
export const boxToWorld = (d: Device, b: Box, scrollY = 0): Box => {
  const s = devScale(d);
  return { x: d.x + b.x * s, y: d.y + (b.y - scrollY) * s, w: b.w * s, h: b.h * s };
};

export const Frame: React.FC<{ d: Device; kind: 'monitor' | 'tablet' | 'phone'; children: React.ReactNode; opacity?: number }> = ({ d, kind, children, opacity = 1 }) => {
  const bez = kind === 'monitor' ? 14 : kind === 'tablet' ? 26 : 12;
  const rad = kind === 'monitor' ? 18 : kind === 'tablet' ? 40 : 52;
  const h = devH(d);
  const s = devScale(d);
  return (
    <div style={{ position: 'absolute', left: d.x - bez, top: d.y - bez, width: d.w + bez * 2, height: h + bez * 2, borderRadius: rad, background: C.ink, opacity }}>
      <div style={{ position: 'absolute', left: bez, top: bez, width: d.w, height: h, borderRadius: Math.max(4, rad - bez), overflow: 'hidden', background: C.surface }}>
        <div style={{ position: 'absolute', left: 0, top: 0, width: d.cssW, height: d.cssH, transform: `scale(${s})`, transformOrigin: '0 0' }}>{children}</div>
      </div>
      {kind === 'tablet' ? <div style={{ position: 'absolute', left: d.w + bez * 1.5 - 4, top: h / 2 + bez - 8, width: 8, height: 8, borderRadius: 4, background: '#2A3550' }} /> : null}
      {kind === 'phone' ? <div style={{ position: 'absolute', left: (d.w + bez * 2) / 2 - 50, top: bez + 10, width: 100, height: 26, borderRadius: 13, background: C.ink }} /> : null}
    </div>
  );
};

// ---------- kurzor a klik (obrazovkový prostor, konstantní velikost) ----------
export type CursorKey = { f: number; x: number; y: number; click?: boolean }; // světové souřadnice
/** Dotyk prstu na tabletu/telefonu: kroužek v místě ťuknutí (bez šipky). */
export const Touches: React.FC<{ taps: { f: number; x: number; y: number }[]; cam: Cam; f: number }> = ({ taps, cam, f }) => (
  <AbsoluteFill style={{ pointerEvents: 'none' }}>
    {taps.filter((t) => f >= t.f - 6 && f < t.f + 16).map((t, i) => {
      const p = toScreen(cam, t.x, t.y);
      const k = f < t.f ? ramp(f, t.f - 6, t.f) : 1;
      const out = f < t.f ? 0 : (f - t.f) / 16;
      return (
        <React.Fragment key={i}>
          <div style={{ position: 'absolute', left: p.x - 30, top: p.y - 30, width: 60, height: 60, borderRadius: 30, background: 'rgba(14,26,51,0.22)',
            border: '3px solid rgba(255,255,255,0.9)', opacity: k * (1 - out), transform: `scale(${1 - 0.15 * k})` }} />
          {f >= t.f ? <div style={{ position: 'absolute', left: p.x - 40, top: p.y - 40, width: 80, height: 80, borderRadius: 40,
            background: 'rgba(30,75,184,0.30)', transform: `scale(${0.4 + out * 0.9})`, opacity: 1 - out }} /> : null}
        </React.Fragment>
      );
    })}
  </AbsoluteFill>
);

export const Cursor: React.FC<{ keys: CursorKey[]; cam: Cam; f: number; show?: [number, number] }> = ({ keys, cam, f, show }) => {
  if (!keys.length) return null;
  if (show && (f < show[0] || f > show[1])) return null;
  let a = keys[0], b = keys[0];
  for (let i = 0; i < keys.length - 1; i++) if (f >= keys[i].f) { a = keys[i]; b = keys[i + 1]; }
  if (f >= keys[keys.length - 1].f) a = b = keys[keys.length - 1];
  // pohyb trvá max 22 f a končí v čase b.f − 4 (kurzor „zamíří“ a pak klikne)
  const end = b.f - 4, start = Math.max(a.f, end - 22);
  const t = a === b ? 1 : interpolate(f, [start, end], [0, 1], { ...clamp, easing: EASE });
  const arc = Math.sin(Math.PI * t) * 18;
  const wx = a.x + (b.x - a.x) * t, wy = a.y + (b.y - a.y) * t;
  const p = toScreen(cam, wx, wy);
  const lastClick = [...keys].reverse().find((k) => k.click && f >= k.f);
  const since = lastClick ? f - lastClick.f : 99;
  const press = since < 3 ? 0.86 : since < 8 ? interpolate(since, [3, 8], [0.86, 1]) : 1;
  const fade = show ? Math.min(ramp(f, show[0], show[0] + 8), 1 - ramp(f, show[1] - 8, show[1])) : 1;
  const ring = since < 20 ? since / 20 : 1;
  const rp = lastClick ? toScreen(cam, lastClick.x, lastClick.y) : p;
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', opacity: fade }}>
      {since < 20 ? (
        <div style={{ position: 'absolute', left: rp.x - 40, top: rp.y - 40, width: 80, height: 80, borderRadius: 40,
          background: 'rgba(30,75,184,0.30)', transform: `scale(${0.3 + ring * 0.9})`, opacity: 1 - ring }} />
      ) : null}
      <svg width={40} height={40} viewBox="0 0 24 24" style={{ position: 'absolute', left: p.x - 5, top: p.y - 3 + arc * 0, transform: `scale(${press})`, transformOrigin: '5px 3px' }}>
        <path d="M5 3 L5 19.5 L9.3 15.4 L12.2 21.6 L15 20.3 L12.1 14.3 L18 14.1 Z" fill={C.ink} stroke="#fff" strokeWidth={1.4} strokeLinejoin="round" />
      </svg>
    </AbsoluteFill>
  );
};

// ---------- rohové závorky kolem prvku (obrazovkový prostor) ----------
export const Brackets: React.FC<{ b: Box; cam: Cam; f: number; at: number; until?: number; color?: string; pad?: number }> = ({ b, cam, f, at, until = 1e9, color = C.primary, pad = 10 }) => {
  if (f < at || f > until + 10) return null;
  const k = ramp(f, at, at + 14, 0, 1, EASE_OUT);
  const out = 1 - ramp(f, until, until + 10);
  const p1 = toScreen(cam, b.x, b.y), p2 = toScreen(cam, b.x + b.w, b.y + b.h);
  const off = (1 - k) * 22 + pad;
  const L = Math.min(34, (p2.x - p1.x) / 3, (p2.y - p1.y) / 2);
  const T = 4;
  const corner = (x: number, y: number, sx: number, sy: number) => (
    <React.Fragment key={`${sx}${sy}`}>
      <div style={{ position: 'absolute', left: sx > 0 ? x : x - L, top: sy > 0 ? y : y - T, width: L, height: T, background: color, borderRadius: 2 }} />
      <div style={{ position: 'absolute', left: sx > 0 ? x : x - T, top: sy > 0 ? y : y - L, width: T, height: L, background: color, borderRadius: 2 }} />
    </React.Fragment>
  );
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', opacity: k * out }}>
      {corner(p1.x - off, p1.y - off, 1, 1)}
      {corner(p2.x + off, p1.y - off, -1, 1)}
      {corner(p1.x - off, p2.y + off, 1, -1)}
      {corner(p2.x + off, p2.y + off, -1, -1)}
    </AbsoluteFill>
  );
};

// ---------- noční pás (podpis značky) ----------
export const NightStrip: React.FC<{ lit: number; prevLit?: number; f: number; at: number; cell?: number; gap?: number; dark?: boolean; holes?: number[]; short?: number[] }> = ({ lit, prevLit = 0, f, at, cell = 22, gap = 6, dark = true, holes = [], short = [] }) => (
  <div style={{ display: 'flex', gap }}>
    {Array.from({ length: 30 }, (_, i) => {
      const on = i < lit && !holes.includes(i);
      const isNew = i >= prevLit && i < lit;
      const k = isNew ? ramp(f, at + (i - prevLit) * 3, at + (i - prevLit) * 3 + 12) : 1;
      const full = short.includes(i) ? C.nightShort : dark ? C.darkPrimary : C.nightFull;
      const off = dark ? C.darkLine : C.nightNone;
      return (
        <div key={i} style={{ width: cell, height: cell * 2.2, borderRadius: 4, background: off, position: 'relative', overflow: 'hidden' }}>
          {on ? <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: `${k * 100}%`, background: full }} /> : null}
        </div>
      );
    })}
  </div>
);

// ---------- titulek (CZ vypálený, ≥ 56 px) ----------
export const CaptionBox: React.FC<{ text: string; f: number; a: number; b: number }> = ({ text, f, a, b }) => {
  if (f < a || f > b) return null;
  const k = ramp(f, a, a + 10, 0, 1, EASE_OUT);
  const o = Math.min(k, 1 - ramp(f, b - 8, b));
  return (
    <AbsoluteFill style={{ justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 58, pointerEvents: 'none' }}>
      <div style={{
        maxWidth: 1560, padding: '16px 34px 18px', borderRadius: 14, background: 'rgba(17,26,42,0.94)', color: '#fff',
        fontFamily: FONT, fontWeight: 600, fontSize: 56, lineHeight: 1.22, textAlign: 'center', letterSpacing: -0.3,
        opacity: o, transform: `translateY(${(1 - k) * 12}px)`,
      }}>{text}</div>
    </AbsoluteFill>
  );
};

export const Mono: React.FC<{ children: React.ReactNode; style?: React.CSSProperties }> = ({ children, style }) => (
  <span style={{ fontFamily: MONO, ...style }}>{children}</span>
);

export const useF = () => useCurrentFrame();
