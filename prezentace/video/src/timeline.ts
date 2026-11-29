// Jediný zdroj pravdy pro čas: záběry, titulky (CZ vypálené, EN do .srt) i zvuk se odvozují odsud.
export const FPS = 30;
export const BEAT = 24; // 75 BPM
export const beatF = (n: number) => Math.round(n * BEAT);

export const SHOTS = {
  cold: { from: 0, dur: 360 },
  title: { from: 360, dur: 240 },
  ch1: { from: 600, dur: 744 },
  ch2: { from: 1344, dur: 744 },
  ch3: { from: 2088, dur: 600 },
  ch4: { from: 2688, dur: 456 },
  ch5: { from: 3144, dur: 768 },
  ch6: { from: 3912, dur: 456 },
  ch7: { from: 4368, dur: 384 },
  outro: { from: 4752, dur: 348 },
} as const;
export type ShotKey = keyof typeof SHOTS;
export const TOTAL = SHOTS.outro.from + SHOTS.outro.dur; // 5100 = 2:50

export const CARD = 42; // kapitolní karta (1,4 s včetně odchodu)
export const CHAPTERS: { shot: ShotKey; n: number; title: string; en: string }[] = [
  { shot: 'ch1', n: 1, title: 'Pacient přichází', en: 'The patient arrives' },
  { shot: 'ch2', n: 2, title: 'Diagnostika', en: 'Diagnostics' },
  { shot: 'ch3', n: 3, title: 'Zpráva', en: 'The report' },
  { shot: 'ch4', n: 4, title: 'Nezávislost na NIS', en: 'Independent of the hospital system' },
  { shot: 'ch5', n: 5, title: 'Léčba doma', en: 'Treatment at home' },
  { shot: 'ch6', n: 6, title: 'Data pro výzkum', en: 'Data for research' },
  { shot: 'ch7', n: 7, title: 'Bezpečně', en: 'Safely' },
];
/** Kolik buněk nočního pásu svítí po kapitole n (0 = titul, 8 = závěr). */
export const nightLit = (n: number) => Math.min(30, Math.round((n * 30) / 8));

// Titulky: [shot, od (relativně ke shotu), do, CZ, EN]
type Cap = { shot: ShotKey; a: number; b: number; cz: string; en: string; burn?: false };
export const CAPTIONS: Cap[] = [
  { shot: 'cold', a: 236, b: 352, cz: 'Tolik dnes stojí administrativa jednoho pacienta spánkové ambulance.', en: 'That is how much paperwork one sleep clinic patient costs today.', burn: false }, // je přímo ve scéně

  { shot: 'ch1', a: 60, b: 230, cz: 'Dotazník vyplní pacient sám na tabletu.', en: 'Patients fill in the questionnaire themselves, on a tablet.' },
  { shot: 'ch1', a: 456, b: 552, cz: 'Skóre spočítá aplikace.', en: 'The app calculates the score.' },
  { shot: 'ch1', a: 566, b: 734, cz: 'Lékař ho vidí hned.', en: 'The doctor sees it right away.' },

  { shot: 'ch2', a: 60, b: 300, cz: 'Výsledky vyšetření se načtou ze souboru, ne přepisem.', en: 'Test results are loaded from the device file, not retyped.' },
  { shot: 'ch2', a: 320, b: 560, cz: 'Co nesedí, systém ukáže.', en: 'Whatever does not add up, the system points out.' },
  { shot: 'ch2', a: 580, b: 734, cz: 'Rozhoduje lékař.', en: 'The doctor decides.' },

  { shot: 'ch3', a: 60, b: 260, cz: 'Zpráva podle šablony, s celou tabulkou výsledků.', en: 'The report follows a template, with the full results table.' },
  { shot: 'ch3', a: 280, b: 590, cz: 'AI jen navrhne text. Lékař ho potvrdí.', en: 'AI only drafts the text. The doctor confirms it.' },

  { shot: 'ch4', a: 60, b: 250, cz: 'Nemocnice mění systém? Vymění se jeden konektor.', en: 'Hospital changing its system? Swap one connector.' },
  { shot: 'ch4', a: 270, b: 446, cz: 'Data zůstávají v otevřeném standardu FHIR.', en: 'The data stays in the open FHIR standard.' },

  { shot: 'ch5', a: 60, b: 250, cz: 'Přístroj za 35 až 100 tisíc nemá ležet ve skříni.', en: 'A device worth 35 to 100 thousand CZK should not sit in a closet.' },
  { shot: 'ch5', a: 270, b: 440, cz: 'Systém si všimne, že pacientka přístroj nepoužívá.', en: 'The system notices that the patient is not using it.' },
  { shot: 'ch5', a: 460, b: 620, cz: 'Pacientka dostane upozornění a napíše sestře.', en: 'She gets a reminder and messages the nurse.' },
  { shot: 'ch5', a: 636, b: 758, cz: 'Sestra domluví kontrolu.', en: 'The nurse arranges a check-up.' },

  { shot: 'ch6', a: 60, b: 230, cz: 'Stejná data, bez dalšího přepisu, slouží výzkumu.', en: 'The same data, with no retyping, serves research.' },
  { shot: 'ch6', a: 240, b: 338, cz: 'Srovnání centra s celou populací VoZP.', en: 'The centre compared with the whole VoZP population.' },
  { shot: 'ch6', a: 346, b: 446, cz: 'Podobné pacienty najde IRIS Vector Search.', en: 'IRIS Vector Search finds similar patients.' },

  { shot: 'ch7', a: 60, b: 210, cz: 'Celé centrum běží v nemocnici. Data ji neopustí.', en: 'The whole centre runs inside the hospital. The data never leaves.' },
  { shot: 'ch7', a: 228, b: 376, cz: 'Klinické výpočty dělá ověřený kód, ne AI.', en: 'Clinical calculations are done by verified code, not AI.' },
];
export const capFrom = (c: Cap) => SHOTS[c.shot].from + c.a;
export const capTo = (c: Cap) => SHOTS[c.shot].from + c.b;

// Další texty na obrazovce (pro EN .srt)
export const ONSCREEN_EN: { from: number; to: number; en: string }[] = [
  { from: 214, to: 352, en: '20 minutes.' },
  { from: 262, to: 352, en: 'Source: consultation with FN Brno, 27 Nov 2026' },
  { from: SHOTS.title.from + 60, to: SHOTS.title.from + 230, en: 'ClinicFlow · Digital sleep centre' },
  { from: SHOTS.outro.from + 120, to: TOTAL, en: 'ClinicFlow. One data flow for sleep medicine.' },
];
