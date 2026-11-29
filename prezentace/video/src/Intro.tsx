// Úvodní video do decku (strana 4, „Ode dnes to začne s námi“), 8 s, bez zvuku a titulků (mluví řečník).
// Styl jako cinematic video: tablet v rámu → poslední dvě otázky ESS → Odeslat → skóre → přehled lékaře, vyjede toast.
import React from 'react';
import { AbsoluteFill, Img, staticFile, useCurrentFrame } from 'remotion';
import { EASE_OUT, useFonts } from './theme';
import { box, ramp, setView } from './kit';
import { AppScene, P, SceneCfg, aim } from './scenes/AppScene';

export const INTRO_FRAMES = 240;
const N = 'intro';
const TOAST = box(`${N}/doc-toast`, 'toast');

/** toast „Pacient odeslal dotazník“ vyjede zespodu (výřez ze snímku s toastem nad totožným snímkem bez něj) */
const toastOverlay = (f: number) => {
  const k = ramp(f, 158, 174, 0, 1, EASE_OUT);
  if (k <= 0) return null;
  const pad = 14;
  return (
    <div style={{ position: 'absolute', left: TOAST.x - pad, top: TOAST.y - pad, width: TOAST.w + pad * 2, height: TOAST.h + pad * 2, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', transform: `translateY(${(1 - k) * 40}px)`, opacity: k }}>
        <Img src={staticFile(`cap/${N}/doc-toast.png`)} style={{ position: 'absolute', left: -(TOAST.x - pad), top: -(TOAST.y - pad), width: 1920, height: 1080 }} />
      </div>
    </div>
  );
};

const TAB = { x: 400, y: 150, w: 1121 };
const cfg: SceneCfg = {
  devs: [
    { id: 'tab', kind: 'tablet', cssW: 1180, cssH: 820,
      rect: [{ f: 0, ...TAB }, { f: 128, ...TAB }, { f: 156, x: 96, y: 300, w: 760 }],
      states: [{ id: `${N}/q7`, at: 0 }, { id: `${N}/q8`, at: 26 }, { id: `${N}/summary`, at: 56 }, { id: `${N}/done`, at: 92 }] },
    { id: 'doc', kind: 'monitor', cssW: 1920, cssH: 1080,
      rect: [{ f: 128, x: 2050, y: 258, w: 960 }, { f: 156, x: 900, y: 258, w: 960 }],
      states: [{ id: `${N}/doc-before`, at: 0 }], overlay: toastOverlay },
  ],
  cam: [],
  taps: [
    { f: 20, at: P('tab', `${N}/q7`, 'answer') },
    { f: 50, at: P('tab', `${N}/q8`, 'answer') },
    { f: 86, at: P('tab', `${N}/summary`, 'send') },
  ],
  brackets: [
    { at: P('tab', `${N}/done`, 'status'), from: 100, to: 128 },
    { at: { dev: 'doc', b: TOAST }, from: 182, to: 250 },
  ],
};
cfg.cam = [
  { f: 0, x: 960, y: 540, z: 1.0 },
  { f: 56, x: 960, y: 540, z: 1.03 },
  aim(cfg, 80, P('tab', `${N}/summary`, 'send'), 1.35, -220, -120),
  aim(cfg, 92, P('tab', `${N}/summary`, 'send'), 1.35, -220, -120),
  aim(cfg, 112, P('tab', `${N}/done`, 'status'), 1.35),
  aim(cfg, 128, P('tab', `${N}/done`, 'status'), 1.38),
  { f: 158, x: 960, y: 560, z: 1 },
  { f: 170, x: 960, y: 560, z: 1 },
  // toast v pravé dolní třetině, nad ním přehled lékaře (pod monitorem nesmí zůstat prázdné pozadí)
  aim(cfg, 196, { dev: 'doc', b: TOAST }, 1.9, -350, -215),
  aim(cfg, INTRO_FRAMES, { dev: 'doc', b: TOAST }, 1.98, -340, -210),
];

export const DeckIntro: React.FC = () => {
  setView(1920, 1080);
  useFonts();
  const f = useCurrentFrame();
  return (
    <AbsoluteFill>
      <AppScene cfg={cfg} f={f} />
    </AbsoluteFill>
  );
};
