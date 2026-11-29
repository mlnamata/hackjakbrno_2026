// Klipy do decku (prezentace/02 §2): 1120×940 = pravá plocha slidů „split“, bez zvuku a titulků (mluví řečník).
// Stejný jazyk jako cinematic video: zařízení v rámu, 2.5D kamera, kurzor/ťuknutí, rohové závorky.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { C, useFonts } from './theme';
import { Box, ramp, setView } from './kit';
import { AppScene, P, PagePt, SceneCfg, aim } from './scenes/AppScene';

export const CLIP_W = 1120;
export const CLIP_H = 940;
const MON = { x: 60, y: 189, w: 1000 }; // monitor (h ≈ 563)
const PHONE = { x: 380, y: 66, w: 360 }; // telefon (h ≈ 779)
const FULL = { x: 560, y: 470, z: 1 };
const ENTER = [{ f: 0, x: 560, y: 470, z: 0.94, rx: 6 }, { f: 30, ...FULL }];
const desk = (id: string, states: SceneCfg['devs'][0]['states'], extra = {}, rect = [{ f: 0, ...MON }]) =>
  ({ id, kind: 'monitor' as const, cssW: 1920, cssH: 1080, rect, states, ...extra });
const at = (dev: string, id: string, b: Box): PagePt => ({ dev, b, id });

// ------------------------------------------------ Pomůcky & ePoukaz (9 s)
const pom: SceneCfg = {
  devs: [desk('m', [
    { id: 'deck/pom-1', at: 0 }, { id: 'deck/pom-2', at: 92 }, { id: 'deck/pom-3', at: 150 },
    { id: 'deck/pom-4', at: 196 }, { id: 'deck/pom-5', at: 234 },
  ], { scroll: [{ f: 30, y: 0 }, { f: 62, y: 420 }] })],
  cam: [],
  cursorShow: [[36, 232]],
  cursor: [
    { f: 36, at: P('m', 'deck/pom-1', 'card', 0.5, -0.2) },
    { f: 72, at: P('m', 'deck/pom-1', 'size'), click: true },
    { f: 88, at: P('m', 'deck/pom-1', 'add'), click: true },
    { f: 142, at: P('m', 'deck/pom-2', 'rx'), click: true },
    { f: 186, at: P('m', 'deck/pom-3', 'warn', 0.07, 0.42), click: true },
    { f: 226, at: P('m', 'deck/pom-4', 'confirm'), click: true },
  ],
  brackets: [
    { at: P('m', 'deck/pom-2', 'cart'), from: 98, to: 136 },
    { at: P('m', 'deck/pom-3', 'warn'), from: 156, to: 220, color: C.warn },
    { at: at('m', 'deck/pom-5', { x: 1361, y: 1129, w: 320, h: 72 }), from: 244, to: 290, color: C.ok },
  ],
};
pom.cam = [
  ...ENTER, { f: 40, ...FULL },
  aim(pom, 70, P('m', 'deck/pom-1', 'card'), 1.9),
  aim(pom, 94, P('m', 'deck/pom-1', 'card'), 1.9),
  aim(pom, 124, P('m', 'deck/pom-2', 'cart'), 1.8, -120, 40),
  aim(pom, 160, P('m', 'deck/pom-3', 'warn'), 1.65),
  aim(pom, 214, P('m', 'deck/pom-3', 'warn'), 1.7),
  aim(pom, 248, at('m', 'deck/pom-5', { x: 1361, y: 1129, w: 320, h: 72 }), 1.9),
  aim(pom, 270, at('m', 'deck/pom-5', { x: 1361, y: 1129, w: 320, h: 72 }), 1.95),
];

// ------------------------------------------------ Upozornění (7 s)
const ROW = { x: 511, y: 1362, w: 790, h: 150 };
const wl: SceneCfg = {
  devs: [desk('m', [{ id: 'deck/wl-1', at: 0 }, { id: 'home/s011', at: 104, sy: 1000 }],
    { scroll: [{ f: 20, y: 0 }, { f: 56, y: 1100 }] })],
  cam: [],
  cursorShow: [[60, 112]],
  cursor: [
    { f: 60, at: at('m', 'deck/wl-1', ROW), },
    { f: 96, at: P('m', 'deck/wl-1', 'rowAlt'), click: true },
  ],
  brackets: [
    { at: at('m', 'deck/wl-1', ROW), from: 64, to: 98 },
    { at: P('m', 'home/s011', 'warn'), from: 124, to: 240, color: C.bad },
  ],
};
wl.cam = [
  ...ENTER, { f: 56, ...FULL },
  aim(wl, 82, at('m', 'deck/wl-1', ROW), 1.6, 0, 70),
  aim(wl, 102, at('m', 'deck/wl-1', ROW), 1.6, 0, 70),
  aim(wl, 120, P('m', 'home/s011', 'warn'), 1.45, 0, 30),
  aim(wl, 210, P('m', 'home/s011', 'warn'), 1.5, 0, 30),
];

// ------------------------------------------------ Aplikace pacienta (7 s)
const CHART = { x: 17, y: 270, w: 356, h: 330 };
const app: SceneCfg = {
  devs: [{ id: 'ph', kind: 'phone', cssW: 390, cssH: 844, rect: [{ f: 0, ...PHONE }],
    scroll: [{ f: 0, y: 241 }, { f: 96, y: 241 }, { f: 124, y: 900 }],
    states: [{ id: 'home/phone-home', at: 0 }, { id: 'home/phone-values', at: 142, sy: 0 }] }],
  cam: [],
  taps: [{ f: 136, at: P('ph', 'home/phone-home', 'values') }],
  brackets: [
    { at: P('ph', 'home/phone-home', 'device'), from: 22, to: 92, color: C.warn },
    { at: at('ph', 'home/phone-values', CHART), from: 160, to: 230 },
  ],
};
app.cam = [
  { f: 0, x: 560, y: 455, z: 0.96 }, { f: 16, x: 560, y: 455, z: 1 },
  aim(app, 30, P('ph', 'home/phone-home', 'device'), 1.35),
  aim(app, 92, P('ph', 'home/phone-home', 'device'), 1.38),
  { f: 112, x: 560, y: 455, z: 1 },
  { f: 142, x: 560, y: 455, z: 1 },
  aim(app, 166, at('ph', 'home/phone-values', CHART), 1.4),
  aim(app, 210, at('ph', 'home/phone-values', CHART), 1.43),
];

// ------------------------------------------------ Výsledky bez přepisu (10 s)
const vys: SceneCfg = {
  devs: [desk('m', [
    { id: 'import/page', at: 0 }, { id: 'import/parsed', at: 50 }, { id: 'deck/vys-1', at: 150 }, { id: 'deck/vys-2', at: 196 },
  ], { scroll: [{ f: 196, y: 0 }, { f: 240, y: 160 }] })],
  cam: [],
  cursorShow: [[20, 192]],
  cursor: [
    { f: 20, at: P('m', 'import/page', 'sample', 0.3, 4) },
    { f: 42, at: P('m', 'import/page', 'sample', 0.2), click: true },
    { f: 132, at: P('m', 'import/parsed', 'confirm'), click: true },
    { f: 184, at: P('m', 'deck/vys-1', 'link'), click: true },
  ],
  brackets: [
    { at: P('m', 'import/parsed', 'mismatch'), from: 66, to: 124, color: C.warn },
    { at: P('m', 'deck/vys-2', 'arch'), from: 218, to: 320 },
  ],
};
vys.cam = [
  ...ENTER,
  aim(vys, 38, P('m', 'import/page', 'sample'), 1.5),
  { f: 58, ...FULL },
  aim(vys, 78, P('m', 'import/parsed', 'mismatch'), 1.3, 0, 90),
  aim(vys, 120, P('m', 'import/parsed', 'mismatch'), 1.32, 0, 90),
  aim(vys, 138, P('m', 'import/parsed', 'confirm'), 1.5, -180, 0),
  { f: 156, ...FULL },
  aim(vys, 178, P('m', 'deck/vys-1', 'link'), 1.5, -200, 0),
  { f: 200, ...FULL },
  aim(vys, 236, P('m', 'deck/vys-2', 'arch'), 1.2),
  aim(vys, 258, P('m', 'deck/vys-2', 'arch'), 1.22),
  aim(vys, 300, at('m', 'deck/vys-2', { x: 560, y: 497, w: 560, h: 330 }), 1.75),
];

// ------------------------------------------------ 1 zpráva, 2 systémy (7,7 s)
const N = 'nis/inboxes';
const BOTH = { x: 511, y: 440, w: 1171, h: 400 };
const nisOverlay = (f: number) => {
  if (f < 70) return null;
  const k = ramp(f, 110, 128);
  return (
    <>
      {(['a1', 'b1'] as const).map((n) => {
        const b = P('m', N, n).b;
        return <div key={n} style={{ position: 'absolute', left: b.x - 2, top: b.y - 2 + (b.h + 4) * k, width: b.w + 4, height: (b.h + 4) * (1 - k), background: '#fff' }} />;
      })}
      <div style={{ position: 'absolute', left: 1890, top: 1050, width: 26, height: 26, background: C.surface }} />
    </>
  );
};
const nis: SceneCfg = {
  devs: [desk('m', [{ id: 'report/doc-confirmed', at: 0 }, { id: N, at: 70 }], { overlay: nisOverlay })],
  cam: [],
  cursorShow: [[20, 64]],
  cursor: [
    { f: 20, at: P('m', 'report/doc-confirmed', 'sign', -3, -4) },
    { f: 56, at: P('m', 'report/doc-confirmed', 'sign'), click: true },
  ],
  brackets: [
    { at: P('m', N, 'a1'), from: 132, to: 240 },
    { at: P('m', N, 'b1'), from: 132, to: 240 },
  ],
};
nis.cam = [
  ...ENTER,
  aim(nis, 44, P('m', 'report/doc-confirmed', 'sign'), 1.6, -160, 0),
  aim(nis, 62, P('m', 'report/doc-confirmed', 'sign'), 1.6, -160, 0),
  { f: 80, ...FULL },
  aim(nis, 110, at('m', N, BOTH), 1.45),
  aim(nis, 230, at('m', N, BOTH), 1.5),
];

// ------------------------------------------------ Složka pacienta (7 s)
const DOCS = { x: 511, y: 1020, w: 1171, h: 320 };
const slo: SceneCfg = {
  devs: [desk('m', [{ id: 'deck/slo-1', at: 0 }], { scroll: [{ f: 40, y: 0 }, { f: 84, y: 650 }] })],
  cam: [],
  brackets: [
    { at: P('m', 'deck/slo-1', 'pdf'), from: 108, to: 210 },
    { at: P('m', 'deck/slo-1', 'photo'), from: 124, to: 210 },
  ],
};
slo.cam = [
  ...ENTER, { f: 40, ...FULL },
  aim(slo, 100, at('m', 'deck/slo-1', DOCS), 1.45),
  aim(slo, 210, at('m', 'deck/slo-1', DOCS), 1.5),
];

// ------------------------------------------------ Zprávy s pacientem (9 s)
const zp: SceneCfg = {
  devs: [
    { id: 'ph', kind: 'phone', cssW: 390, cssH: 844,
      rect: [{ f: 0, ...PHONE }, { f: 118, ...PHONE }, { f: 148, x: 40, y: 190, w: 290 }],
      states: [{ id: 'deck/zp-1', at: 0 }, { id: 'deck/zp-2', at: 60 }] },
    desk('st', [{ id: 'deck/zp-3', at: 0 }, { id: 'deck/zp-4', at: 196 }], {},
      [{ f: 118, x: 1200, y: 290, w: 720 }, { f: 148, x: 370, y: 290, w: 720 }]),
  ],
  cam: [],
  taps: [{ f: 52, at: P('ph', 'deck/zp-1', 'send') }],
  cursorShow: [[166, 200]],
  cursor: [
    { f: 166, at: P('st', 'deck/zp-3', 'reply', 0.5, 2) },
    { f: 190, at: P('st', 'deck/zp-3', 'reply', 0.4, 0.5), click: true },
  ],
  brackets: [
    { at: P('ph', 'deck/zp-2', 'thread'), from: 70, to: 116 },
    { at: P('st', 'deck/zp-4', 'thread'), from: 206, to: 290 },
  ],
};
zp.cam = [
  { f: 0, x: 560, y: 455, z: 0.96 }, { f: 16, x: 560, y: 455, z: 1 },
  aim(zp, 40, P('ph', 'deck/zp-1', 'send'), 1.3, 0, -80),
  { f: 62, x: 560, y: 455, z: 1 },
  aim(zp, 78, P('ph', 'deck/zp-2', 'thread'), 1.5),
  aim(zp, 116, P('ph', 'deck/zp-2', 'thread'), 1.5),
  { f: 150, x: 560, y: 470, z: 1 },
  aim(zp, 176, P('st', 'deck/zp-3', 'thread'), 2.1, 0, 60),
  aim(zp, 270, P('st', 'deck/zp-4', 'thread'), 2.2, 0, 40),
];

// ------------------------------------------------ Kalendář (7 s)
const kal: SceneCfg = {
  devs: [desk('m', [{ id: 'deck/kal-1', at: 0 }, { id: 'deck/kal-2', at: 90 }, { id: 'deck/kal-3', at: 128 }])],
  cam: [],
  cursorShow: [[24, 136]],
  cursor: [
    { f: 24, at: P('m', 'deck/kal-1', 'times', 0.5, 1.6) },
    { f: 58, at: P('m', 'deck/kal-1', 'slot'), click: true },
    { f: 120, at: P('m', 'deck/kal-2', 'go'), click: true },
  ],
  brackets: [
    { at: P('m', 'deck/kal-1', 'slot'), from: 62, to: 86 },
    { at: P('m', 'deck/kal-3', 'ok'), from: 146, to: 220, color: C.ok },
  ],
};
kal.cam = [
  ...ENTER,
  aim(kal, 48, P('m', 'deck/kal-1', 'times'), 1.7),
  aim(kal, 84, P('m', 'deck/kal-1', 'times'), 1.72),
  // stav s odrolovaným dialogem se prolne během jízdy kamery k tlačítku Objednat
  aim(kal, 108, P('m', 'deck/kal-2', 'go'), 1.6, -150, -60),
  aim(kal, 122, P('m', 'deck/kal-2', 'go'), 1.6, -150, -60),
  { f: 136, ...FULL },
  aim(kal, 152, P('m', 'deck/kal-3', 'ok'), 1.3, 0, 170), // pás potvrzení nahoře, pod ním kalendář (bez prázdna nad monitorem)
  aim(kal, 210, P('m', 'deck/kal-3', 'ok'), 1.33, 0, 170),
];

// ------------------------------------------------ Nový dotazník → karta pacienta → porovnání dotazníků (7 s, mírný zoom)
const DQ_SCROLL = 2380; // karta Dotazníky celá na obrazovce
const dq: SceneCfg = {
  devs: [desk('m', [{ id: 'deck/dq-1', at: 0 }, { id: 'deck/dq-2', at: 24 }, { id: 'deck/dq-3', at: 80 }],
    { scroll: [{ f: 86, y: 0 }, { f: 122, y: DQ_SCROLL }] })],
  cam: [],
  cursorShow: [[36, 82]],
  cursor: [
    { f: 36, at: P('m', 'deck/dq-2', 'toast', 0.2, -1.5) },
    { f: 66, at: P('m', 'deck/dq-2', 'link'), click: true },
  ],
  brackets: [
    { at: P('m', 'deck/dq-2', 'toast'), from: 30, to: 70 },
    { at: P('m', 'deck/dq-3', 'table'), from: 128, to: 210 },
  ],
};
dq.cam = [
  { f: 0, x: 560, y: 470, z: 0.96 }, { f: 20, ...FULL },
  aim(dq, 40, P('m', 'deck/dq-2', 'toast'), 1.3, -120, -60),
  aim(dq, 70, P('m', 'deck/dq-2', 'toast'), 1.3, -120, -60),
  { f: 92, ...FULL },
  { f: 122, ...FULL },
  aim(dq, 140, P('m', 'deck/dq-3', 'table'), 1.12),
  aim(dq, 210, P('m', 'deck/dq-3', 'table'), 1.15),
];

/** Okno decku (1120×940) je skoro čtvercové, monitor 16:9: po úvodním celku (prvních 40 snímků) kamera drží
 *  přiblížení, při kterém monitor vyplní okno, a nevyjede mimo něj, takže ořez padne na rám okna, ne do prázdna. */
const fillMonitor = (cfg: SceneCfg) => {
  const h = MON.w * (1080 / 1920);
  const zMin = CLIP_H / h + 0.02;
  cfg.cam = cfg.cam.map((k) => {
    if (k.f < 40) return k;
    const z = Math.max(k.z, zMin);
    const hw = CLIP_W / 2 / z, hh = CLIP_H / 2 / z;
    const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);
    return { ...k, z, x: clamp(k.x, MON.x + hw, MON.x + MON.w - hw), y: clamp(k.y, MON.y + hh, MON.y + h - hh) };
  });
};
[pom, wl, vys, nis, slo, kal].forEach(fillMonitor); // dq: celý monitor, mírný zoom (přání týmu)

export const CLIPS: Record<string, { cfg: SceneCfg; frames: number; slide: string }> = {
  pomucky: { cfg: pom, frames: 270, slide: 'Pomůcky & ePoukaz' },
  upozorneni: { cfg: wl, frames: 210, slide: 'Upozornění' },
  aplikace: { cfg: app, frames: 210, slide: 'Aplikace pacienta' },
  vysledky: { cfg: vys, frames: 300, slide: 'Výsledky bez přepisu' },
  nis: { cfg: nis, frames: 230, slide: '1 zpráva, 2 systémy' },
  slozka: { cfg: slo, frames: 210, slide: 'Složka pacienta' },
  zpravy: { cfg: zp, frames: 270, slide: 'Zprávy (WhatsApp → ClinicFlow)' },
  kalendar: { cfg: kal, frames: 210, slide: 'Kalendář' },
  dotaznik: { cfg: dq, frames: 210, slide: 'Nový dotazník a porovnání' },
};

export const DeckClip: React.FC<{ clip: string }> = ({ clip }) => {
  setView(CLIP_W, CLIP_H);
  useFonts();
  const f = useCurrentFrame();
  return (
    <AbsoluteFill>
      <AppScene cfg={CLIPS[clip].cfg} f={f} />
    </AbsoluteFill>
  );
};
