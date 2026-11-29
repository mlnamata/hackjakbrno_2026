// Kapitoly 1–6: skutečné snímky aplikace (prezentace/capture/capture.mjs), čas v snímcích relativně ke kapitole.
// Karta kapitoly zakrývá snímky 0–42, akce proto začíná kolem snímku 36.
import React from 'react';
import { C } from '../theme';
import { ramp } from '../kit';
import { AppScene, P, PB, SceneCfg, aim } from './AppScene';
import type { SceneProps } from '.';

const MON = { x: 150, y: 100, w: 1620 }; // monitor přes celý obraz (h ≈ 911)
const FULL = { x: 960, y: 556, z: 1 };
const ENTER = [{ f: 30, x: 960, y: 556, z: 0.92, rx: 7 }, { f: 72, ...FULL }]; // 2.5D příchod zařízení
const desk = (id: string, states: SceneCfg['devs'][0]['states'], rect = [{ f: 0, ...MON }], extra = {}) =>
  ({ id, kind: 'monitor' as const, cssW: 1920, cssH: 1080, rect, states, ...extra });

// ---------------------------------------------------------------- 1 · Pacient přichází
const T = 'tablet';
const ch1: SceneCfg = {
  devs: [
    desk('nurse', [{ id: 'tablet/kiosk', at: 0 }, { id: 'tablet/pick', at: 100 }],
      [{ f: 0, ...MON }, { f: 166, ...MON }, { f: 198, x: -1750, y: 100, w: 1620 }]),
    { id: 'tab', kind: 'tablet', cssW: 1180, cssH: 820,
      rect: [{ f: 166, x: 2050, y: 150, w: 1121 }, { f: 198, x: 400, y: 150, w: 1121 }, { f: 548, x: 400, y: 150, w: 1121 }, { f: 588, x: 96, y: 300, w: 760 }],
      states: [
        { id: `${T}/start`, at: 0 }, { id: `${T}/q1`, at: 204 }, { id: `${T}/q2`, at: 240 }, { id: `${T}/q3`, at: 266 },
        { id: `${T}/q4`, at: 288 }, { id: `${T}/q5`, at: 308 }, { id: `${T}/q6`, at: 326 }, { id: `${T}/q7`, at: 342 },
        { id: `${T}/q8`, at: 358 }, { id: `${T}/body`, at: 374 }, { id: `${T}/summary`, at: 414 }, { id: `${T}/done`, at: 456 },
      ] },
    desk('doc', [{ id: `${T}/doc-before`, at: 0 }, { id: `${T}/doc-toast`, at: 606 }],
      [{ f: 548, x: 2050, y: 258, w: 960 }, { f: 588, x: 900, y: 258, w: 960 }]),
  ],
  cam: [],
  cursorShow: [[40, 160]],
  cursor: [
    { f: 40, at: P('nurse', `${T}/kiosk`, 'pick', 1.6, 2.4) },
    { f: 92, at: P('nurse', `${T}/kiosk`, 'pick'), click: true },
    { f: 142, at: P('nurse', `${T}/pick`, 'hand'), click: true },
  ],
  taps: [
    { f: 198, at: P('tab', `${T}/start`, 'start') },
    ...[234, 260, 282, 302, 320, 336, 352, 368].map((f, i) => ({ f, at: P('tab', `${T}/q${i + 1}`, 'answer') })),
    { f: 450, at: P('tab', `${T}/summary`, 'send') },
  ],
  brackets: [
    { at: P('nurse', `${T}/pick`, 'row'), from: 112, to: 146 },
    { at: P('tab', `${T}/done`, 'status'), from: 482, to: 540 },
    { at: P('doc', `${T}/doc-toast`, 'toast'), from: 650, to: 736 },
  ],
};
ch1.cam = [
  ...ENTER,
  { f: 96, ...FULL },
  aim(ch1, 120, P('nurse', `${T}/pick`, 'row'), 1.45),
  aim(ch1, 146, P('nurse', `${T}/pick`, 'row'), 1.45),
  { f: 166, ...FULL },
  { f: 198, x: 960, y: 540, z: 1 },
  { f: 330, x: 960, y: 540, z: 1.05 },
  { f: 456, x: 960, y: 540, z: 1 },
  aim(ch1, 480, P('tab', `${T}/done`, 'status'), 1.5),
  aim(ch1, 548, P('tab', `${T}/done`, 'status'), 1.5),
  { f: 590, x: 960, y: 560, z: 1 },
  aim(ch1, 620, P('doc', `${T}/doc-toast`, 'toast'), 1.0),
  aim(ch1, 652, P('doc', `${T}/doc-toast`, 'toast'), 2.3, -60, -20),
  aim(ch1, 744, P('doc', `${T}/doc-toast`, 'toast'), 2.4, -60, -20),
];

// ---------------------------------------------------------------- 2 · Diagnostika
const I = 'import';
const ch2: SceneCfg = {
  devs: [desk('m', [{ id: `${I}/page`, at: 0 }, { id: `${I}/parsed`, at: 120 }, { id: `${I}/confirmed`, at: 562 }])],
  cam: [],
  cursorShow: [[40, 132], [520, 580]],
  cursor: [
    { f: 40, at: P('m', `${I}/page`, 'sample', 0.3, 6) },
    { f: 108, at: P('m', `${I}/page`, 'sample', 0.2), click: true },
    { f: 520, at: P('m', `${I}/parsed`, 'confirm', -1.5, -3) },
    { f: 552, at: P('m', `${I}/parsed`, 'confirm'), click: true },
  ],
  brackets: [
    { at: P('m', `${I}/page`, 'sample'), from: 74, to: 112 },
    { at: P('m', `${I}/parsed`, 'mismatch'), from: 336, to: 518, color: C.warn },
    { at: P('m', `${I}/confirmed`, 'ok'), from: 586, to: 736, color: C.ok },
  ],
};
ch2.cam = [
  ...ENTER,
  aim(ch2, 100, P('m', `${I}/page`, 'sample'), 1.5),
  aim(ch2, 118, P('m', `${I}/page`, 'sample'), 1.5),
  { f: 150, ...FULL },
  { f: 200, ...FULL },
  aim(ch2, 240, P('m', `${I}/parsed`, 'table'), 1.6, 0, 90),
  aim(ch2, 310, P('m', `${I}/parsed`, 'table'), 1.65, 0, 90),
  aim(ch2, 346, P('m', `${I}/parsed`, 'mismatch'), 1.45, 0, 120),
  aim(ch2, 512, P('m', `${I}/parsed`, 'mismatch'), 1.5, 0, 120),
  { f: 540, x: 1100, y: 640, z: 1.15 },
  { f: 566, ...FULL },
  aim(ch2, 600, P('m', `${I}/confirmed`, 'ok'), 1.4),
  aim(ch2, 744, P('m', `${I}/confirmed`, 'ok'), 1.45),
];

// ---------------------------------------------------------------- 3 · Zpráva
const R = 'report';
const ch3: SceneCfg = {
  devs: [desk('m', [
    { id: `${R}/patient`, at: 0 }, { id: `${R}/editor`, at: 96 }, { id: `${R}/ai-before`, at: 250 },
    { id: `${R}/ai-after`, at: 310 }, { id: `${R}/ai-confirmed`, at: 432 }, { id: `${R}/doc`, at: 536 },
  ], [{ f: 0, ...MON }], { scroll: [{ f: 120, y: 0 }, { f: 236, y: 920 }] })],
  cam: [],
  cursorShow: [[40, 100], [262, 446]],
  cursor: [
    { f: 40, at: P('m', `${R}/patient`, 'mk', 0.2, 4) },
    { f: 84, at: P('m', `${R}/patient`, 'mk'), click: true },
    { f: 262, at: P('m', `${R}/ai-before`, 'ai', -2, 2) },
    { f: 302, at: P('m', `${R}/ai-before`, 'ai'), click: true },
    { f: 426, at: P('m', `${R}/ai-after`, 'ok'), click: true },
  ],
  brackets: [
    { at: P('m', `${R}/ai-after`, 'sec'), from: 318, to: 424, color: C.ai },
    { at: P('m', `${R}/ai-confirmed`, 'badge'), from: 442, to: 526, color: C.ok },
  ],
};
ch3.cam = [
  ...ENTER,
  aim(ch3, 80, P('m', `${R}/patient`, 'mk'), 1.4),
  { f: 104, ...FULL },
  { f: 130, x: 960, y: 556, z: 1.12 },
  { f: 236, x: 900, y: 556, z: 1.12 },
  { f: 250, ...FULL },
  aim(ch3, 280, P('m', `${R}/ai-before`, 'sec'), 1.6),
  aim(ch3, 424, P('m', `${R}/ai-before`, 'sec'), 1.65),
  aim(ch3, 452, P('m', `${R}/ai-confirmed`, 'badge'), 2.3, 220, 20),
  aim(ch3, 522, P('m', `${R}/ai-confirmed`, 'badge'), 2.35, 220, 20),
  { f: 548, ...FULL },
  { f: 600, x: 960, y: 556, z: 1.04 },
];

// ---------------------------------------------------------------- 4 · Nezávislost na NIS
const N = 'nis/inboxes';
const a1 = () => P('m', N, 'a1');
const b1 = () => P('m', N, 'b1');
/** schránky: první (nová) zpráva se „doručí“ (stírá se zakrytí shora dolů), rušivý indikátor vpravo dole zakrytý */
const nisOverlay = (f: number) => {
  if (f < 110) return null;
  const k = ramp(f, 168, 186);
  return (
    <>
      {[a1(), b1()].map((p, i) => (
        <div key={i} style={{ position: 'absolute', left: p.b.x - 2, top: p.b.y - 2 + (p.b.h + 4) * k, width: p.b.w + 4, height: (p.b.h + 4) * (1 - k), background: '#fff' }} />
      ))}
      <div style={{ position: 'absolute', left: 1890, top: 1050, width: 26, height: 26, background: C.surface }} />
    </>
  );
};
const ch4: SceneCfg = {
  devs: [desk('m', [{ id: `${R}/doc-confirmed`, at: 0 }, { id: N, at: 110 }], [{ f: 0, ...MON }], { overlay: nisOverlay })],
  cam: [],
  cursorShow: [[40, 100]],
  cursor: [
    { f: 40, at: P('m', `${R}/doc-confirmed`, 'sign', -3, -4) },
    { f: 86, at: P('m', `${R}/doc-confirmed`, 'sign'), click: true },
  ],
  brackets: [
    { at: a1(), from: 190, to: 300 },
    { at: b1(), from: 190, to: 440 },
  ],
};
ch4.cam = [
  ...ENTER,
  aim(ch4, 80, P('m', `${R}/doc-confirmed`, 'sign'), 1.5, -300, 0),
  aim(ch4, 100, P('m', `${R}/doc-confirmed`, 'sign'), 1.5, -300, 0),
  { f: 124, ...FULL },
  { f: 150, x: 960, y: 520, z: 1.12 },
  { f: 200, x: 960, y: 520, z: 1.15 },
  aim(ch4, 246, a1(), 1.85),
  aim(ch4, 290, a1(), 1.9),
  aim(ch4, 326, b1(), 1.85),
  aim(ch4, 456, b1(), 1.95),
];

// ---------------------------------------------------------------- 5 · Léčba doma
const H = 'home';
const ch5: SceneCfg = {
  devs: [
    desk('m', [{ id: `${H}/s011`, at: 0 }], [{ f: 0, ...MON }, { f: 300, ...MON }, { f: 334, x: -1750, y: 100, w: 1620 }],
      { scroll: [{ f: 92, y: 0 }, { f: 140, y: 1000 }] }),
    { id: 'ph', kind: 'phone', cssW: 390, cssH: 844,
      rect: [{ f: 300, x: 2050, y: 118, w: 390 }, { f: 336, x: 765, y: 118, w: 390 }, { f: 548, x: 765, y: 118, w: 390 }, { f: 584, x: 250, y: 150, w: 360 }],
      scroll: [{ f: 0, y: 391 - 150 }], // phone-home je oříznutý od 900 CSS px (scripts/crop_textures.py)
      states: [{ id: `${H}/phone-home`, at: 0 }, { id: `${H}/phone-msg-new`, at: 452 }, { id: `${H}/phone-msg-typed`, at: 494 }, { id: `${H}/phone-msg-sent`, at: 534 }] },
    desk('staff', [{ id: `${H}/staff-thread`, at: 0 }, { id: `${H}/staff-typed`, at: 616 }, { id: `${H}/staff-replied`, at: 660 }],
      [{ f: 548, x: 2050, y: 258, w: 960 }, { f: 584, x: 760, y: 258, w: 1060 }]),
  ],
  cam: [],
  cursorShow: [[596, 676]],
  cursor: [
    { f: 596, at: P('staff', `${H}/staff-typed`, 'reply', 0.5, 2.2) },
    { f: 612, at: P('staff', `${H}/staff-typed`, 'reply', 0.3, 0.5), click: true },
    { f: 654, at: P('staff', `${H}/staff-typed`, 'send'), click: true },
  ],
  taps: [
    { f: 484, at: P('ph', `${H}/phone-msg-new`, 'topic') },
    { f: 528, at: P('ph', `${H}/phone-msg-typed`, 'send') },
  ],
  brackets: [
    { at: P('m', `${H}/s011`, 'warn'), from: 160, to: 292, color: C.bad },
    { at: P('ph', `${H}/phone-home`, 'device'), from: 362, to: 444, color: C.warn },
    { at: P('staff', `${H}/staff-replied`, 'thread'), from: 672, to: 760 },
  ],
};
ch5.cam = [
  ...ENTER,
  { f: 88, x: 1090, y: 520, z: 1.35 }, // přiblížit na obsah dřív, než se stránka posune (fixní sidebar je jen nahoře)
  { f: 132, x: 1090, y: 520, z: 1.35 },
  aim(ch5, 156, P('m', `${H}/s011`, 'warn'), 1.4, 0, -30),
  aim(ch5, 292, P('m', `${H}/s011`, 'warn'), 1.45, 0, -30),
  { f: 338, x: 960, y: 540, z: 1 },
  aim(ch5, 364, P('ph', `${H}/phone-home`, 'device'), 1.55),
  aim(ch5, 444, P('ph', `${H}/phone-home`, 'device'), 1.6),
  { f: 462, x: 960, y: 540, z: 1.0 },
  { f: 548, x: 960, y: 540, z: 1.0 },
  { f: 586, x: 960, y: 560, z: 1 },
  aim(ch5, 620, P('staff', `${H}/staff-typed`, 'thread'), 1.55, 0, 120),
  aim(ch5, 768, P('staff', `${H}/staff-typed`, 'thread'), 1.6, 0, 120),
];

// ---------------------------------------------------------------- 6 · Data pro výzkum
const V = 'research';
const VOZP = { x: 484, y: 1830, w: 1224, h: 690 };
const ch6: SceneCfg = {
  devs: [desk('m', [
    { id: `${V}/page`, at: 0 }, { id: `${V}/filtered`, at: 106 }, { id: `${V}/similar`, at: 340, sy: 240 }, // oříznuto od 5400 CSS px
  ], [{ f: 0, ...MON }], { scroll: [{ f: 140, y: 0 }, { f: 222, y: 1640 }, { f: 346, y: 1640 }, { f: 347, y: 240 }] })],
  cam: [],
  cursorShow: [[40, 116]],
  cursor: [
    { f: 40, at: P('m', `${V}/page`, 'filter', 3, 3) },
    { f: 98, at: P('m', `${V}/page`, 'filter'), click: true },
  ],
  brackets: [
    { at: P('m', `${V}/filtered`, 'count'), from: 116, to: 160 },
    { at: { ...PB('m', VOZP), id: `${V}/filtered` }, from: 236, to: 330 },
    { at: P('m', `${V}/similar`, 'similar'), from: 366, to: 446 },
  ],
};
ch6.cam = [
  ...ENTER,
  aim(ch6, 92, P('m', `${V}/page`, 'filter'), 1.5, 260, 0),
  aim(ch6, 116, P('m', `${V}/page`, 'filter'), 1.5, 260, 0),
  { f: 150, ...FULL },
  { f: 222, ...FULL },
  aim(ch6, 250, PB('m', VOZP), 1.2),
  aim(ch6, 330, PB('m', VOZP), 1.24),
  { f: 344, ...FULL },
  aim(ch6, 372, P('m', `${V}/similar`, 'similar'), 1.32),
  aim(ch6, 456, P('m', `${V}/similar`, 'similar'), 1.36),
];

const mk = (cfg: SceneCfg): React.FC<SceneProps> => ({ f }) => <AppScene cfg={cfg} f={f} />;
export const CFGS = { ch1, ch2, ch3, ch4, ch5, ch6 };
export const Ch1 = mk(ch1);
export const Ch2 = mk(ch2);
export const Ch3 = mk(ch3);
export const Ch4 = mk(ch4);
export const Ch5 = mk(ch5);
export const Ch6 = mk(ch6);
