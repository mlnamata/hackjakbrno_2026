// Tabulka zvukových efektů: každý řádek = konkrétní pohyb v obraze. Časy jen relativně ke SHOTS (nikdy holé číslo).
// Kliky, ťuknutí a přejezdy zařízení se odvozují z konfigurace scén (scenes/Chapters.tsx), takže sedí i po změně časování.
// −1 snímek: kompenzace zpoždění zvukové stopy po kódování AAC (aesthetic-rules S5).
import { CHAPTERS, SHOTS, ShotKey } from './timeline';
import { CFGS } from './scenes/Chapters';

export type Sfx = { from: number; src: string; volume: number; dur?: number; note: string };

const S = SHOTS;
const PRE = 1;

const fromScenes: Sfx[] = Object.entries(CFGS).flatMap(([k, cfg]) => {
  const base = S[k as ShotKey].from;
  const clicks = (cfg.cursor ?? []).filter((c) => c.click)
    .map((c) => ({ from: base + c.f - PRE, src: 'switch-click-quick.mp3', volume: 0.32, dur: 20, note: `${k} klik kurzoru` }));
  // ťuknutí: střídání dvou vzorků a klesající hlasitost (proti „kulometu“, S2)
  const taps = (cfg.taps ?? []).map((t, i) => ({
    from: base + t.f - PRE, src: i % 2 ? 'switch-tap.mp3' : 'switch-click-quick.mp3', volume: Math.max(0.16, 0.3 - i * 0.014), dur: 18, note: `${k} ťuknutí ${i + 1}`,
  }));
  // přejezd zařízení (posun o víc než 500 px)
  const moves = cfg.devs.flatMap((d) => d.rect.slice(1).flatMap((r, i) => {
    const a = d.rect[i];
    return Math.abs(r.x - a.x) > 500 ? [{ from: base + a.f, src: 'swoosh-quick.mp3', volume: 0.22, dur: 26, note: `${k} přejezd ${d.id}` }] : [];
  }));
  return [...clicks, ...taps, ...moves];
});

export const SFX: Sfx[] = [
  // cold open: pero zaškrtává 8 odpovědí, tři přepisy na klávesnici
  { from: S.cold.from + 24, src: 'pen-write-paper.mp3', volume: 0.5, dur: 44, note: 'pero, otázky 1–4' },
  { from: S.cold.from + 66, src: 'pen-write-paper.mp3', volume: 0.45, dur: 50, note: 'pero, otázky 5–8 + součet' },
  { from: S.cold.from + 128, src: 'keyboard.mp3', volume: 0.5, dur: 22, note: 'přepis 1×' },
  { from: S.cold.from + 156, src: 'keyboard.mp3', volume: 0.5, dur: 22, note: 'přepis 2×' },
  { from: S.cold.from + 184, src: 'keyboard.mp3', volume: 0.5, dur: 22, note: 'přepis 3×' },
  { from: S.cold.from + 210, src: 'swoosh-slow.mp3', volume: 0.35, dur: 40, note: 'ztmavnutí, „20 minut.“' },
  // titul: symbol se nakreslí
  { from: S.title.from + 6, src: 'light-aura.mp3', volume: 0.3, dur: 80, note: 'kreslení symbolu' },
  // kapitolní karty: měkký přechod na příchodu, odjezd nahoru
  ...CHAPTERS.flatMap((c) => [
    { from: S[c.shot].from - 4, src: 'transition-soft.mp3', volume: 0.32, dur: 40, note: `karta ${c.n} příchod` },
    { from: S[c.shot].from + 28, src: 'swoosh-quick.mp3', volume: 0.22, dur: 24, note: `karta ${c.n} odjezd` },
  ]),
  ...fromScenes,
  // ruční akcenty v kapitolách
  { from: S.ch1.from + 606, src: 'chime-crystal.mp3', volume: 0.16, dur: 50, note: 'toast „Pacient odeslal dotazník“' },
  { from: S.ch2.from + 120, src: 'sweep-short.mp3', volume: 0.2, dur: 20, note: 'hodnoty načtené ze souboru' },
  { from: S.ch3.from + 308, src: 'light-aura.mp3', volume: 0.12, dur: 40, note: 'AI návrh (fialový blok)' },
  { from: S.ch3.from + 534, src: 'paper-slide.mp3', volume: 0.25, dur: 30, note: 'náhled zprávy' },
  { from: S.ch4.from + 166, src: 'sweep-short.mp3', volume: 0.24, dur: 20, note: 'zpráva dorazí do NIS-A i NIS-B' },
  { from: S.ch4.from + 170, src: 'chime-crystal.mp3', volume: 0.13, dur: 50, note: 'doručeno' },
  { from: S.ch5.from + 616, src: 'keyboard.mp3', volume: 0.38, dur: 34, note: 'sestra píše odpověď' },
  { from: S.ch7.from + 106, src: 'sweep-short.mp3', volume: 0.18, dur: 20, note: 'spojení tablet → server' },
  { from: S.ch7.from + 122, src: 'sweep-short.mp3', volume: 0.16, dur: 20, note: 'spojení server → konektory' },
  // závěr: riser → úder při logu → dozvuk
  { from: S.outro.from + 40, src: 'riser-cine.mp3', volume: 0.3, dur: 60, note: 'noční pás se dovyplní' },
  { from: S.outro.from + 96, src: 'impact-deep-whoosh.mp3', volume: 0.45, dur: 120, note: 'logo (jediný velký úder)' },
  { from: S.outro.from + 124, src: 'sparkle.mp3', volume: 0.18, dur: 90, note: 'wordmark, dozvuk' },
];
