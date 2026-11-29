import { useEffect, useState } from 'react';
import { Easing, continueRender, delayRender } from 'remotion';
import * as F from './fontData';

// Tokeny z web/src/app/globals.css (revize 28. 11.), viz DESIGN.md §2
export const C = {
  primary: '#1E4BB8',
  primarySoft: '#E8EEF9',
  ink: '#0E1A33',
  muted: '#5B6782',
  line: '#DDE3EC',
  surface: '#F4F6F9',
  white: '#FFFFFF',
  dark: '#111A2A',
  darkLine: '#2A3A58',
  darkPrimary: '#7EA2FF',
  ok: '#15703F',
  warn: '#9A5300',
  bad: '#B42318',
  ai: '#6B3FC4',
  nightFull: '#1E4BB8',
  nightShort: '#A7B9DF',
  nightNone: '#E9EDF3',
  paper: '#F5F2EA',
};

export const FONT = "'Atkinson Next', 'Segoe UI', sans-serif";
export const MONO = "'Atkinson Mono', Consolas, monospace";

const EXT = 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF';
const LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD,U+2192,U+2190,U+00B7';

const buf = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;
const face = async (family: string, b64: string, range: string) => {
  const f = new FontFace(family, buf(b64), { weight: '200 800', unicodeRange: range });
  document.fonts.add(await f.load());
};
export const fontsReady = Promise.all([
  face('Atkinson Next', F.nextLatin, LATIN),
  face('Atkinson Next', F.nextExt, EXT),
  face('Atkinson Mono', F.monoLatin, LATIN),
  face('Atkinson Mono', F.monoExt, EXT),
]);

// Dynamika „klidná péče“: měkký start, velmi měkké dosednutí, bez přestřelu
export const EASE = Easing.bezier(0.45, 0, 0.2, 1);
export const EASE_OUT = Easing.bezier(0.16, 0.6, 0.2, 1);

/** Čeká na písma jen ve stránce, která opravdu renderuje snímky (delayRender na úrovni modulu
 *  by visel i v nečinné stránce pro výběr kompozice a po timeoutu shodil celý render). */
export const useFonts = () => {
  const [h] = useState(() => delayRender('fonts'));
  useEffect(() => {
    fontsReady.then(() => continueRender(h), (e) => { console.error('[fonts]', e); continueRender(h); });
  }, [h]);
};
