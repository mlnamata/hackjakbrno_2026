// Titulky .srt ze stejné časové osy jako video: node scripts/srt.mjs → ../out/clinicflow-cinematic.{en,cs}.srt
import fs from 'node:fs';
import path from 'node:path';
import { CAPTIONS, CHAPTERS, ONSCREEN_EN, SHOTS, FPS, CARD, capFrom, capTo } from '../src/timeline.ts';

const t = (f) => {
  const ms = Math.round((f / FPS) * 1000);
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
};
const cards = CHAPTERS.map((c) => ({ a: SHOTS[c.shot].from + 4, b: SHOTS[c.shot].from + CARD - 6, cz: `${c.n} · ${c.title}`, en: `${c.n} · ${c.en}` }));
const caps = CAPTIONS.map((c) => ({ a: capFrom(c), b: capTo(c), cz: c.cz, en: c.en }));
const extraCz = [
  { a: 214, b: 352, cz: '20 minut.' }, { a: 262, b: 352, cz: 'Zdroj: konzultace FN Brno, 27. 11. 2026' },
  { a: SHOTS.title.from + 60, b: SHOTS.title.from + 230, cz: 'ClinicFlow · Digitální spánkové centrum' },
  { a: SHOTS.outro.from + 150, b: SHOTS.outro.from + 340, cz: 'ClinicFlow. Jeden datový tok pro spánkovou medicínu.' },
];
const write = (lang, items) => {
  const rows = items.sort((x, y) => x.a - y.a).map((x, i) => `${i + 1}\n${t(x.a)} --> ${t(x.b)}\n${x.text}\n`);
  const out = path.resolve(import.meta.dirname, `../../out/clinicflow-cinematic.${lang}.srt`);
  fs.writeFileSync(out, rows.join('\n'));
  console.log(out, rows.length);
};
write('en', [...cards, ...caps].map((x) => ({ a: x.a, b: x.b, text: x.en })).concat(ONSCREEN_EN.map((o) => ({ a: o.from, b: o.to, text: o.en }))));
write('cs', [...cards, ...caps].map((x) => ({ a: x.a, b: x.b, text: x.cz })).concat(extraCz.map((o) => ({ a: o.a, b: o.b, text: o.cz }))));
