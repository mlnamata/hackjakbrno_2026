// Modul Cukr (diabetologie), NÁHLED: syntetická data ze senzorů glukózy (CGM) generovaná deterministicky přímo ve
// webu, bez napojení na server a NIS. Klinické metriky počítá deterministický kód níže, ne LLM (AGENTS.md §3).
//
// Metriky a cíle podle mezinárodního konsenzu o čase v cílovém rozmezí:
//   Battelino T. et al. Clinical Targets for Continuous Glucose Monitoring Data Interpretation: Recommendations From
//   the International Consensus on Time in Range. Diabetes Care 2019;42(8):1593–1603. doi:10.2337/dci19-0028
//   Pásma (mmol/l): velmi nízká < 3,0 · nízká 3,0–3,8 · cílová 3,9–10,0 · vysoká 10,1–13,9 · velmi vysoká > 13,9
//   Cíle (DM 1 a 2):          TIR > 70 %, TBR < 3,9 pod 4 %, TBR < 3,0 pod 1 %, TAR > 10,0 pod 25 %, TAR > 13,9 pod 5 %
//   Starší / vysoké riziko:   TIR > 50 %, TBR < 3,9 pod 1 %, TAR > 13,9 pod 10 %
//   Variabilita: CV ≤ 36 %. Dostatek dat: 14 dní a senzor nošený ≥ 70 % času. Epizoda hypoglykémie ≥ 15 min.
//   GMI (mmol/mol) = 12,71 + 4,70587 × průměrná glykémie (mmol/l)  (Bergenstal R. M. et al., Diabetes Care 2018;41:2275).
// Jednotky UCUM: mmol/L, %, mmol/mol. Prahy jsou návrh k ověření s diabetologem, stejně jako u modulu NIV (docs/30).

export const DAYS = 14;
export const STEP_MIN = 15; // jedno měření senzoru za 15 min (CGM dává 1–5 min, pro náhled stačí)
export const PER_DAY = (24 * 60) / STEP_MIN;
/** Konec sledovaného období (půlnoc), období = 14 dní před ním. */
export const PERIOD_END = new Date(2026, 10, 29);
export const LIMITS = { veryLow: 3.0, low: 3.9, high: 10.0, veryHigh: 13.9 } as const;
export const SOURCE = "Mezinárodní konsenzus TIR (Battelino 2019)";

export type Targets = "standard" | "older";
export const TARGETS: Record<Targets, { label: string; tir: number; tbr: number; tbr2: number; tar2: number }> = {
  standard: { label: "standardní cíle", tir: 70, tbr: 4, tbr2: 1, tar2: 5 },
  older: { label: "cíle pro starší / vysoké riziko hypoglykémie", tir: 50, tbr: 1, tbr2: 1, tar2: 10 },
};

type Profile = {
  base: number; dayVar: number; dawn: number; meal: number; nightDip: number; dipDays: number;
  noise: number; coverage: number; silentDays: number; seed: number;
};

export type DmPatient = {
  id: string; name: string; rc: string; birthDate: string; sex: "female" | "male"; age: number;
  dx: "E10" | "E11"; therapy: string; sensor: string; cloud: string; targets: Targets;
  hba1c: { date: string; value: number }[]; nextVisit: string;
  sleep?: { text: string; tone: "ok" | "warn" | "bad" | "neutral" }; // stejný pacient ve spánkovém modulu
  profile: Profile;
};

// Fiktivní osoby. S0xx jsou titíž syntetičtí pacienti jako ve spánkovém modulu (E11 v jejich datech, stejné jméno,
// RČ i datum narození, scripts/generate_synthetic.py); D0xx jsou jen v modulu Cukr. RČ mají neplatnou kontrolní číslici.
export const DM_PATIENTS: DmPatient[] = [
  {
    id: "D001", name: "Tereza Malá", rc: "995412/3427", birthDate: "1999-04-12", sex: "female", age: 27,
    dx: "E10", therapy: "Inzulinová pumpa, hybridní uzavřená smyčka", sensor: "Dexcom G7", cloud: "Dexcom Clarity", targets: "standard",
    hba1c: [{ date: "2026-05-14", value: 51 }, { date: "2026-08-20", value: 49 }, { date: "2026-11-12", value: 48 }], nextVisit: "2027-02-10",
    profile: { base: 6.4, dayVar: 0.5, dawn: 0.5, meal: 4.2, nightDip: 0, dipDays: 0, noise: 0.5, coverage: 0.96, silentDays: 0, seed: 14 },
  },
  {
    id: "D002", name: "Ondřej Bartoš", rc: "920903/2815", birthDate: "1992-09-03", sex: "male", age: 34,
    dx: "E10", therapy: "Inzulinová pera, režim bazál-bolus", sensor: "FreeStyle Libre 3", cloud: "LibreView", targets: "standard",
    hba1c: [{ date: "2026-06-02", value: 55 }, { date: "2026-10-30", value: 53 }], nextVisit: "2026-12-08",
    profile: { base: 5.7, dayVar: 0.8, dawn: 0.3, meal: 5.5, nightDip: 3.8, dipDays: 0.45, noise: 0.75, coverage: 0.93, silentDays: 0, seed: 22 },
  },
  {
    id: "D003", name: "Klára Novotná", rc: "075221/4436", birthDate: "2007-02-21", sex: "female", age: 19,
    dx: "E10", therapy: "Inzulinová pera, režim bazál-bolus", sensor: "FreeStyle Libre 3", cloud: "LibreView", targets: "standard",
    hba1c: [{ date: "2026-04-22", value: 71 }, { date: "2026-09-15", value: 67 }], nextVisit: "2026-12-03",
    profile: { base: 8.4, dayVar: 2.0, dawn: 1.4, meal: 6.0, nightDip: 3.5, dipDays: 0.3, noise: 1.3, coverage: 0.61, silentDays: 0, seed: 33 },
  },
  {
    id: "D004", name: "Radek Urban", rc: "740630/1957", birthDate: "1974-06-30", sex: "male", age: 52,
    dx: "E11", therapy: "Bazální inzulin a metformin", sensor: "FreeStyle Libre 3", cloud: "LibreView", targets: "standard",
    hba1c: [{ date: "2026-03-18", value: 66 }, { date: "2026-09-24", value: 71 }], nextVisit: "2026-12-15",
    profile: { base: 8.4, dayVar: 1.0, dawn: 1.6, meal: 4.8, nightDip: 0, dipDays: 0, noise: 0.7, coverage: 0.9, silentDays: 0, seed: 44 },
  },
  {
    id: "S001", name: "Alena Hrubá", rc: "545301/4170", birthDate: "1954-03-01", sex: "female", age: 72,
    dx: "E11", therapy: "Metformin, diagnostické nošení senzoru 14 dní", sensor: "FreeStyle Libre 3", cloud: "LibreView", targets: "older",
    hba1c: [{ date: "2026-02-10", value: 52 }, { date: "2026-10-05", value: 54 }], nextVisit: "2027-01-12",
    sleep: { text: "Těžká obstrukční spánková apnoe", tone: "neutral" },
    profile: { base: 6.9, dayVar: 0.6, dawn: 1.0, meal: 4.0, nightDip: 0, dipDays: 0, noise: 0.5, coverage: 0.94, silentDays: 0, seed: 55 },
  },
  {
    id: "S045", name: "Pavel Král", rc: "631019/6669", birthDate: "1963-10-19", sex: "male", age: 63,
    dx: "E11", therapy: "Metformin", sensor: "FreeStyle Libre 3", cloud: "LibreView", targets: "standard",
    hba1c: [{ date: "2026-04-09", value: 60 }, { date: "2026-10-21", value: 64 }], nextVisit: "2026-12-11",
    sleep: { text: "Těžká OSA, nedostatečná adherence k PAP", tone: "bad" },
    profile: { base: 8.4, dayVar: 0.9, dawn: 2.0, meal: 4.6, nightDip: 0, dipDays: 0, noise: 0.6, coverage: 0.88, silentDays: 0, seed: 66 },
  },
  {
    id: "S054", name: "Marie Veselá", rc: "416108/1676", birthDate: "1941-11-08", sex: "female", age: 85,
    dx: "E11", therapy: "Empagliflozin", sensor: "FreeStyle Libre 3", cloud: "LibreView", targets: "older",
    hba1c: [{ date: "2026-07-01", value: 57 }], nextVisit: "2027-01-20",
    sleep: { text: "Těžká OSA, na PAP, adherence dobrá", tone: "ok" },
    profile: { base: 7.4, dayVar: 0.6, dawn: 0.8, meal: 3.8, nightDip: 0, dipDays: 0, noise: 0.5, coverage: 0.66, silentDays: 4, seed: 77 },
  },
  {
    id: "S033", name: "Hana Pokorná", rc: "825403/9852", birthDate: "1982-04-03", sex: "female", age: 44,
    dx: "E11", therapy: "Empagliflozin", sensor: "Dexcom G7", cloud: "Dexcom Clarity", targets: "standard",
    hba1c: [{ date: "2026-05-27", value: 48 }, { date: "2026-11-03", value: 46 }], nextVisit: "2027-03-02",
    sleep: { text: "Středně těžká OSA, na PAP, adherence dobrá", tone: "ok" },
    profile: { base: 5.9, dayVar: 0.4, dawn: 0.5, meal: 3.6, nightDip: 0, dipDays: 0, noise: 0.45, coverage: 0.97, silentDays: 0, seed: 88 },
  },
];

export const DX_LABEL: Record<DmPatient["dx"], string> = { E10: "DM 1. typu", E11: "DM 2. typu" };
export const display = (p: DmPatient) => `${p.id} · ${p.sex === "female" ? "žena" : "muž"} · ${p.age} let`;
export const findPatient = (id: string) => DM_PATIENTS.find((p) => p.id === id);

// ---- syntetický signál (deterministický) ----
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const bump = (x: number, mu: number, sigma: number) => Math.exp(-((x - mu) ** 2) / (2 * sigma ** 2));
const meal = (x: number) => (x <= 0 ? 0 : (x / 0.9) * Math.exp(1 - x / 0.9)); // vrchol 1 za 0,9 h po jídle

/** Měření po 15 min za 14 dní: `null` = senzor nebyl nošen nebo neposlal data. */
export function readings(p: DmPatient): (number | null)[] {
  const pr = p.profile, rnd = mulberry32(pr.seed * 7919);
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(2 * Math.PI * rnd());
  const out: (number | null)[] = [];
  let ar = 0;
  for (let d = 0; d < DAYS; d++) {
    const off = gauss() * pr.dayVar;
    const meals = [7.5, 12.5, 18.5].map((t) => ({ t: t + (rnd() - 0.5) * 1.3, a: pr.meal * (0.6 + rnd() * 0.8) }));
    const dip = rnd() < pr.dipDays ? pr.nightDip * (0.7 + rnd() * 0.5) : pr.nightDip * 0.12;
    const dipAt = 2 + rnd() * 2.5;
    for (let s = 0; s < PER_DAY; s++) {
      const h = (s * STEP_MIN) / 60;
      ar = 0.88 * ar + gauss() * pr.noise;
      let g = pr.base + off + pr.dawn * bump(h, 6.5, 1.4) - dip * bump(h, dipAt, 0.8) + ar;
      for (const m of meals) g += m.a * (meal(h - m.t) + meal(h + 24 - m.t) * 0.3);
      out.push(Math.round(Math.min(22.2, Math.max(2.2, g)) * 10) / 10);
    }
  }
  // výpadky: posledních N dní bez dat, pak souvislé úseky (sundaný senzor, výměna) do zadaného pokrytí
  const n = out.length;
  for (let i = n - pr.silentDays * PER_DAY; i < n; i++) out[i] = null;
  const want = Math.round(n * (1 - pr.coverage));
  let missing = out.filter((v) => v === null).length, guard = 0;
  while (missing < want && guard++ < 500) {
    const len = 8 + Math.floor(rnd() * 40), at = Math.floor(rnd() * (n - len));
    for (let i = at; i < at + len && missing < want; i++) if (out[i] !== null) { out[i] = null; missing++; }
  }
  return out;
}

// ---- metriky (Battelino 2019) ----
export type Metrics = {
  coverage: number; days: number; mean: number | null; sd: number | null; cv: number | null; gmi: number | null;
  veryLow: number; low: number; inRange: number; high: number; veryHigh: number; // % času
  nightHypo: number; lastDataDaysAgo: number;
};

const pct = (n: number, total: number) => (total ? Math.round((n / total) * 1000) / 10 : 0);

export function metrics(values: (number | null)[]): Metrics {
  const v = values.filter((x): x is number => x !== null);
  const n = v.length;
  const mean = n ? v.reduce((a, b) => a + b, 0) / n : null;
  const sd = n > 1 && mean !== null ? Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : null;
  const cnt = (f: (x: number) => boolean) => v.filter(f).length;
  // noční epizody < 3,0 (00–06 h): souvislý úsek alespoň jednoho měření (= 15 min)
  let nightHypo = 0, inRun = false;
  values.forEach((x, i) => {
    const night = (i % PER_DAY) < (6 * 60) / STEP_MIN;
    const below = night && x !== null && x < LIMITS.veryLow;
    if (below && !inRun) nightHypo++;
    inRun = below;
  });
  let last = values.length - 1;
  while (last >= 0 && values[last] === null) last--;
  return {
    coverage: pct(n, values.length), days: Math.round(values.length / PER_DAY),
    mean: mean === null ? null : Math.round(mean * 10) / 10,
    sd: sd === null ? null : Math.round(sd * 10) / 10,
    cv: sd !== null && mean ? Math.round((sd / mean) * 1000) / 10 : null,
    gmi: mean === null ? null : Math.round(12.71 + 4.70587 * mean),
    veryLow: pct(cnt((x) => x < LIMITS.veryLow), n),
    low: pct(cnt((x) => x >= LIMITS.veryLow && x < LIMITS.low), n),
    inRange: pct(cnt((x) => x >= LIMITS.low && x <= LIMITS.high), n),
    high: pct(cnt((x) => x > LIMITS.high && x <= LIMITS.veryHigh), n),
    veryHigh: pct(cnt((x) => x > LIMITS.veryHigh), n),
    nightHypo,
    lastDataDaysAgo: last < 0 ? DAYS : Math.floor((values.length - 1 - last) / PER_DAY),
  };
}

// ---- nálezy (pozorování pro lékaře, ne doporučení léčby) ----
export type Severity = "high" | "medium" | "low";
export type Finding = { code: string; severity: Severity; title: string; text: string };
const f1 = (x: number) => x.toLocaleString("cs-CZ", { maximumFractionDigits: 1 });

export function findings(p: DmPatient, m: Metrics): Finding[] {
  const t = TARGETS[p.targets], out: Finding[] = [];
  const tbr = Math.round((m.veryLow + m.low) * 10) / 10;
  if (m.veryLow > t.tbr2) out.push({ code: "tbr2", severity: "high", title: "Hypoglykémie pod 3,0 mmol/l",
    text: `${f1(m.veryLow)} % času, cíl pod ${t.tbr2} %.` });
  if (tbr > t.tbr) out.push({ code: "tbr", severity: "high", title: "Čas pod cílovým rozmezím",
    text: `${f1(tbr)} % času pod 3,9 mmol/l, cíl pod ${t.tbr} %.` });
  if (m.nightHypo > 0) out.push({ code: "night", severity: "high", title: "Noční hypoglykémie",
    text: `${m.nightHypo} ${m.nightHypo === 1 ? "epizoda" : m.nightHypo < 5 ? "epizody" : "epizod"} pod 3,0 mmol/l mezi 0 a 6 h za ${DAYS} dní.` });
  if (m.inRange < t.tir) out.push({ code: "tir", severity: "medium", title: "Málo času v cílovém rozmezí",
    text: `${f1(m.inRange)} % času v rozmezí 3,9–10,0 mmol/l, cíl nad ${t.tir} %.` });
  if (m.veryHigh > t.tar2) out.push({ code: "tar2", severity: "medium", title: "Výrazná hyperglykémie",
    text: `${f1(m.veryHigh)} % času nad 13,9 mmol/l, cíl pod ${t.tar2} %.` });
  if (m.cv !== null && m.cv > 36) out.push({ code: "cv", severity: "medium", title: "Vysoká variabilita glykémie",
    text: `Variační koeficient ${f1(m.cv)} %, cíl do 36 %.` });
  if (m.lastDataDaysAgo >= 2) out.push({ code: "sync", severity: "low", title: "Senzor neposílá data",
    text: `Poslední data před ${m.lastDataDaysAgo} dny. Ověřit výměnu senzoru nebo aplikaci v telefonu.` });
  if (m.coverage < 70) out.push({ code: "coverage", severity: "low", title: "Málo dat ze senzoru",
    text: `Senzor nošen ${f1(m.coverage)} % času, pro spolehlivé metriky je potřeba alespoň 70 %. Hodnoty jsou orientační.` });
  return out;
}

export const SEVERITY_RANK: Record<Severity, number> = { high: 0, medium: 1, low: 2 };
export const SEVERITY_CS: Record<Severity, string> = { high: "vysoká", medium: "střední", low: "nízká" };

// ---- AGP: denní profil (percentily přes dny pro každou čtvrthodinu) ----
export type AgpPoint = { slot: number; p5: number; p25: number; p50: number; p75: number; p95: number };

function quantile(sorted: number[], q: number) {
  const i = (sorted.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}

/** Percentily 5/25/50/75/95 pro každou čtvrthodinu dne; okno ±30 min vyhladí křivky (jako AGP report). */
export function agp(values: (number | null)[]): AgpPoint[] {
  const out: AgpPoint[] = [];
  for (let s = 0; s < PER_DAY; s++) {
    const pool: number[] = [];
    for (let d = 0; d < DAYS; d++) for (let k = -2; k <= 2; k++) {
      const v = values[d * PER_DAY + ((s + k + PER_DAY) % PER_DAY)];
      if (v !== null && v !== undefined) pool.push(v);
    }
    if (pool.length < 5) continue;
    pool.sort((a, b) => a - b);
    const r = (q: number) => Math.round(quantile(pool, q) * 10) / 10;
    out.push({ slot: s, p5: r(0.05), p25: r(0.25), p50: r(0.5), p75: r(0.75), p95: r(0.95) });
  }
  return out;
}

/** Den sledovaného období (0 = nejstarší) jako datum. */
export function dayDate(d: number): Date {
  const x = new Date(PERIOD_END);
  x.setDate(x.getDate() - DAYS + d);
  return x;
}

/** „15. 11. 2026“ (místní datum, bez převodu do UTC). */
export const czDay = (d: Date) => `${d.getDate()}. ${d.getMonth() + 1}. ${d.getFullYear()}`;

export type DmRow = { p: DmPatient; values: (number | null)[]; m: Metrics; f: Finding[]; worst: Severity | null };

let rowsCache: DmRow[] | null = null;
/** Všichni pacienti s metrikami a nálezy (spočítá se jednou za načtení stránky). */
export function dmRows(): DmRow[] {
  rowsCache ??= DM_PATIENTS.map((p) => {
    const values = readings(p), m = metrics(values), f = findings(p, m);
    const worst = f.length ? f.reduce((a, b) => (SEVERITY_RANK[b.severity] < SEVERITY_RANK[a.severity] ? b : a)).severity : null;
    return { p, values, m, f, worst };
  });
  return rowsCache;
}
