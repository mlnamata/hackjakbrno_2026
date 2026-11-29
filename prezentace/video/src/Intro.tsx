// Úvodní video do decku (strana 4, „Ode dnes to začne s námi“) a jeho pokračování (strana 5), bez zvuku a titulků.
// Jedna scéna na jedné časové ose, rozdělená na dvě videa, aby na sebe navazovala pixel na pixel:
//   DeckIntro  (0 … INTRO_END-1): tablet → poslední dvě otázky ESS → Odeslat → skóre → přehled lékaře přes celou
//              obrazovku, BEZ notifikace (poslední snímek = společný snímek, media/intro-dashboard.png).
//   DeckIntro2 (INTRO_END-1 … END): začíná tím samým snímkem, vyjede notifikace „Pacient odeslal dotazník“, klik na
//              jméno → karta pacientky → sjede na kartu Dotazníky (porovnání odpovědí otázku po otázce).
import React from 'react';
import { AbsoluteFill, Img, staticFile, useCurrentFrame } from 'remotion';
import { EASE_OUT, useFonts } from './theme';
import { box, ramp, setView } from './kit';
import { AppScene, P, SceneCfg, aim } from './scenes/AppScene';

const N = 'intro';
const TOAST = box(`${N}/doc-toast`, 'toast');
const TABLE = box(`${N}/card`, 'table');

export const INTRO_END = 216; // délka DeckIntro; jeho poslední snímek (INTRO_END-1) je první snímek DeckIntro2
const T_TOAST = 228; // notifikace vyjede
const T_CLICK = 282; // klik na jméno v notifikaci
const T_CARD = 292; // karta pacientky
const END = 410;
export const INTRO2_FRAMES = END - (INTRO_END - 1);
const SCROLL = Math.max(0, Math.round(TABLE.y - (1080 - TABLE.h) / 2 - 40)); // tabulka Dotazníky uprostřed obrazovky

/** notifikace vyjede zespodu (výřez ze snímku s notifikací nad totožným snímkem bez ní); po kliku zmizí */
const toastOverlay = (f: number) => {
  if (f >= T_CARD) return null;
  const k = ramp(f, T_TOAST, T_TOAST + 16, 0, 1, EASE_OUT);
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
const MON_BIG = { x: 160, y: 90, w: 1600 }; // přehled lékaře přes celou obrazovku (konec intra)
const FULL = { x: 960, y: 540, z: 1 };
const cfg: SceneCfg = {
  devs: [
    { id: 'tab', kind: 'tablet', cssW: 1180, cssH: 820,
      rect: [{ f: 0, ...TAB }, { f: 128, ...TAB }, { f: 156, x: 96, y: 300, w: 760 }, { f: 172, x: 96, y: 300, w: 760 },
        { f: 198, x: -820, y: 300, w: 760, o: 0 }],
      states: [{ id: `${N}/q7`, at: 0 }, { id: `${N}/q8`, at: 26 }, { id: `${N}/summary`, at: 56 }, { id: `${N}/done`, at: 92 }] },
    { id: 'doc', kind: 'monitor', cssW: 1920, cssH: 1080,
      rect: [{ f: 128, x: 2050, y: 258, w: 960 }, { f: 156, x: 900, y: 258, w: 960 }, { f: 172, x: 900, y: 258, w: 960 }, { f: 200, ...MON_BIG }],
      states: [{ id: `${N}/doc-before`, at: 0 }, { id: `${N}/card`, at: T_CARD }],
      scroll: [{ f: T_CARD + 8, y: 0 }, { f: T_CARD + 50, y: SCROLL }],
      overlay: toastOverlay },
  ],
  cam: [],
  taps: [
    { f: 20, at: P('tab', `${N}/q7`, 'answer') },
    { f: 50, at: P('tab', `${N}/q8`, 'answer') },
    { f: 86, at: P('tab', `${N}/summary`, 'send') },
  ],
  cursorShow: [[T_TOAST + 22, T_CARD + 4]],
  cursor: [
    { f: T_TOAST + 22, at: { ...P('doc', `${N}/doc-toast`, 'toast'), ax: 0.2, ay: -1.5 } },
    { f: T_CLICK, at: P('doc', `${N}/doc-toast`, 'link'), click: true },
  ],
  brackets: [
    { at: P('tab', `${N}/done`, 'status'), from: 100, to: 128 },
    { at: P('doc', `${N}/doc-toast`, 'toast'), from: T_TOAST + 18, to: T_CLICK + 4 },
    { at: P('doc', `${N}/card`, 'table'), from: T_CARD + 60, to: END + 10 },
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
  { f: 172, x: 960, y: 560, z: 1 },
  { f: 200, ...FULL },
  { f: T_TOAST + 6, ...FULL }, // společný snímek a začátek druhého videa: celý přehled, kamera stojí
  aim(cfg, T_TOAST + 30, P('doc', `${N}/doc-toast`, 'toast'), 1.3, -260, -140),
  aim(cfg, T_CLICK + 4, P('doc', `${N}/doc-toast`, 'toast'), 1.3, -260, -140),
  { f: T_CARD + 10, ...FULL },
  { f: T_CARD + 50, ...FULL },
  aim(cfg, T_CARD + 66, P('doc', `${N}/card`, 'table'), 1.12),
  aim(cfg, END, P('doc', `${N}/card`, 'table'), 1.15),
];

const Scene: React.FC<{ offset: number }> = ({ offset }) => {
  setView(1920, 1080);
  useFonts();
  const f = useCurrentFrame() + offset;
  return (
    <AbsoluteFill>
      <AppScene cfg={cfg} f={f} />
    </AbsoluteFill>
  );
};

export const DeckIntro: React.FC = () => <Scene offset={0} />;
export const DeckIntro2: React.FC = () => <Scene offset={INTRO_END - 1} />;
