// Scéna se skutečnými snímky aplikace: zařízení (monitor/tablet/telefon) ve „světě“, kamera, kurzor, dotyky, závorky.
// Vše, co ukazuje na prvek, se zadává v souřadnicích stránky (CSS px z layout.json) a převádí se na svět podle
// aktuální polohy zařízení a scrollu, takže závorky a kurzor sedí i když zařízení zrovna jede.
import React from 'react';
import { AbsoluteFill, interpolate } from 'remotion';
import { C, EASE } from '../theme';
import {
  Box, Brackets, Cam, CamKey, Cursor, Device, Frame, ScrollKey, Screens, State, Touches, World, box, camAt, devScale, pageH, scrollAt, toScreen, VIEW,
} from '../kit';

export type RectKey = { f: number; x: number; y: number; w: number; o?: number };
export type Dev = {
  id: string;
  kind: 'monitor' | 'tablet' | 'phone';
  cssW: number;
  cssH: number;
  rect: RectKey[];
  states: State[];
  scroll?: ScrollKey[];
  /** překryvy v souřadnicích stránky (nad snímkem, pod rámem) */
  overlay?: (f: number) => React.ReactNode;
};
export type PagePt = { dev: string; b: Box; ax?: number; ay?: number; id?: string }; // ax/ay = kotva v boxu, id = snímek, ze kterého box je
export type SceneCfg = {
  devs: Dev[];
  cam: CamKey[];
  cursor?: { f: number; at: PagePt; click?: boolean }[];
  cursorShow?: [number, number][]; // úseky, kdy je kurzor vidět
  taps?: { f: number; at: PagePt }[];
  brackets?: { at: PagePt; from: number; to: number; color?: string; pad?: number }[];
  bg?: string;
};

export const rectAt = (keys: RectKey[], f: number) => {
  if (keys.length === 1) return { ...keys[0], o: keys[0].o ?? 1 };
  const fs = keys.map((k) => k.f);
  const o = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: EASE } as const;
  return {
    f, x: interpolate(f, fs, keys.map((k) => k.x), o), y: interpolate(f, fs, keys.map((k) => k.y), o),
    w: interpolate(f, fs, keys.map((k) => k.w), o), o: interpolate(f, fs, keys.map((k) => k.o ?? 1), o),
  };
};
const devAt = (d: Dev, f: number): Device & { o: number } => {
  const r = rectAt(d.rect, f);
  return { x: r.x, y: r.y, w: r.w, cssW: d.cssW, cssH: d.cssH, o: r.o };
};
/** bod stránky → svět v čase f */
/** scroll, který platí pro box: pevný scroll snímku, scroll zařízení jen u snímků delších než obrazovka */
const scrollFor = (d: Dev, p: PagePt, f: number) => {
  const st = p.id ? d.states.find((s) => s.id === p.id) : undefined;
  if (st?.sy !== undefined) return st.sy;
  if (p.id && pageH(p.id) <= d.cssH) return 0;
  return scrollAt(d.scroll, f);
};
export const ptWorld = (cfg: SceneCfg, p: PagePt, f: number) => {
  const d = cfg.devs.find((x) => x.id === p.dev)!;
  const dv = devAt(d, f);
  const s = devScale(dv), sy = scrollFor(d, p, f);
  return { x: dv.x + (p.b.x + p.b.w * (p.ax ?? 0.5)) * s, y: dv.y + (p.b.y + p.b.h * (p.ay ?? 0.5) - sy) * s };
};
export const boxWorld = (cfg: SceneCfg, p: PagePt, f: number): Box => {
  const d = cfg.devs.find((x) => x.id === p.dev)!;
  const dv = devAt(d, f);
  const s = devScale(dv), sy = scrollFor(d, p, f);
  return { x: dv.x + p.b.x * s, y: dv.y + (p.b.y - sy) * s, w: p.b.w * s, h: p.b.h * s };
};
/** kamera zamířená na box stránky: z tak, aby box zabral `fill` šířky obrazu (nebo pevné z) */
export const aim = (cfg: SceneCfg, f: number, p: PagePt, z: number, dx = 0, dy = 0): CamKey => {
  const b = boxWorld(cfg, p, f);
  return { f, x: b.x + b.w / 2 + dx, y: b.y + b.h / 2 + dy, z };
};
export const P = (dev: string, id: string, name: string, ax?: number, ay?: number): PagePt => ({ dev, b: box(id, name), ax, ay, id });
export const PB = (dev: string, b: Box, ax?: number, ay?: number): PagePt => ({ dev, b, ax, ay });

export const AppScene: React.FC<{ cfg: SceneCfg; f: number; children?: React.ReactNode }> = ({ cfg, f, children }) => {
  const cam: Cam = camAt(cfg.cam, f);
  const cur = (cfg.cursor ?? []).map((k) => ({ f: k.f, click: k.click, ...ptWorld(cfg, k.at, f) }));
  const taps = (cfg.taps ?? []).map((t) => ({ f: t.f, ...ptWorld(cfg, t.at, f) }));
  const show = (cfg.cursorShow ?? []).find(([a, b]) => f >= a && f <= b);
  return (
    <AbsoluteFill>
      <World cam={cam} bg={cfg.bg ?? C.primarySoft}>
        {cfg.devs.map((d) => {
          const dv = devAt(d, f);
          if (dv.o <= 0.001) return null;
          // zařízení úplně mimo záběr se nevykresluje (šetří paměť renderu: textury mají až 3840×4600 px)
          const a = toScreen(cam, dv.x - 40, dv.y - 40), b = toScreen(cam, dv.x + dv.w + 40, dv.y + dv.cssH * devScale(dv) + 40);
          if (b.x < 0 || a.x > VIEW.w || b.y < 0 || a.y > VIEW.h) return null;
          return (
            <Frame key={d.id} d={dv} kind={d.kind} opacity={dv.o}>
              <Screens states={d.states} f={f} cssH={d.cssH} scroll={d.scroll} />
              {d.overlay ? <div style={{ position: 'absolute', left: 0, top: -scrollAt(d.scroll, f), width: d.cssW }}>{d.overlay(f)}</div> : null}
            </Frame>
          );
        })}
      </World>
      {(cfg.brackets ?? []).map((b, i) => (
        <Brackets key={i} b={boxWorld(cfg, b.at, f)} cam={cam} f={f} at={b.from} until={b.to} color={b.color} pad={b.pad} />
      ))}
      {taps.length ? <Touches taps={taps} cam={cam} f={f} /> : null}
      {cur.length && show ? <Cursor keys={cur.filter((k) => k.f >= show[0] - 30 && k.f <= show[1] + 30)} cam={cam} f={f} show={show} /> : null}
      {children}
    </AbsoluteFill>
  );
};
