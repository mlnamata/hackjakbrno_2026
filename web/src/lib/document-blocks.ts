// Tvorba dokumentu: bloky textu poskládané z dat pacienta, aby lékař nemusel údaje přepisovat.
// Text skládá deterministický kód z API (žádná AI). Chybějící hodnota = „údaj chybí“, nic se nedomýšlí.
import { alertLabel } from "@/lib/labels";
import { monoTable } from "@/lib/reports";
import type { Night, PapSummary, PatientDetail, Series, Table, TimelineEvent } from "@/lib/types";

export const MISSING = "údaj chybí";

/** Blok v nabídce (z dat) i v dokumentu. `source` říká, odkud text pochází. */
export type DocBlock = {
  uid: string;
  kind: string;
  title: string;
  text: string;
  source: string;
  group: string;
  mono?: boolean;
  edited?: boolean;
  titleEdited?: boolean;
  /** Vlastní nastavení bloku (období, podrobnost, počet položek); bez něj blok řídí globální nastavení. */
  opts?: DocOptions;
};

export type DocSources = {
  patient: PatientDetail;
  obs: Series | null;
  summary: PapSummary | null;
  nights: Night[];
  timeline: TimelineEvent[];
  tables: { reportTitle: string; table: Table }[];
  opts?: DocOptions;
};

/** Rozsah a podrobnost dat, které si lékař nastaví v tvorbě dokumentu. */
export type Detail = "brief" | "standard" | "full";
/** days = období ve dnech (1–730), rows = vlastní počet položek (nocí v tabulce, měření ESS, událostí); null = podle podrobnosti. */
export type DocOptions = { days: number; detail: Detail; rows: number | null };
export const DEFAULT_OPTIONS: DocOptions = { days: 30, detail: "standard", rows: null };
export const DAYS_CHOICES = [7, 14, 30, 90, 180, 365] as const;
export const DAYS_MAX = 730;
export const ROWS_MAX = 365;
/** Nastavení ze starší verze konceptu (bez rows) nebo z ručního zadání doplní a omezí na povolený rozsah. */
export function normalizeOptions(o: Partial<DocOptions> | undefined): DocOptions {
  const days = Math.round(Number(o?.days));
  const rows = o?.rows == null ? null : Math.round(Number(o.rows));
  return {
    days: Number.isFinite(days) ? Math.min(DAYS_MAX, Math.max(1, days)) : DEFAULT_OPTIONS.days,
    detail: o?.detail && o.detail in DETAIL_CS ? o.detail : DEFAULT_OPTIONS.detail,
    rows: rows == null || !Number.isFinite(rows) ? null : Math.min(ROWS_MAX, Math.max(1, rows)),
  };
}
export const sameOptions = (a: DocOptions, b: DocOptions) => a.days === b.days && a.detail === b.detail && a.rows === b.rows;
/** Krátký popis nastavení bloku, např. „45 dní · podrobně · 20 položek“. */
export function describeOptions(o: DocOptions, config: OptionKey[]): string {
  const parts: string[] = [];
  if (config.includes("days")) parts.push(`${o.days} ${daysCs(o.days)}`);
  if (config.includes("detail")) parts.push(DETAIL_CS[o.detail].toLowerCase());
  if (config.includes("rows") && o.rows != null) parts.push(`${o.rows} ${o.rows === 1 ? "položka" : o.rows < 5 ? "položky" : "položek"}`);
  return parts.join(" · ");
}
export type OptionKey = "days" | "detail" | "rows";
const daysCs = (n: number) => (n === 1 ? "den" : n < 5 ? "dny" : "dní");
export const DETAIL_CS: Record<Detail, string> = { brief: "Stručně", standard: "Běžně", full: "Podrobně" };
const pick = <T,>(o: DocOptions | undefined, v: Record<Detail, T>): T => v[o?.detail ?? "standard"];
const nightsCs = (n: number) => (n === 1 ? "noc" : n < 5 ? "noci" : "nocí");

const num = (v: number | null | undefined, digits = 1) =>
  v === null || v === undefined || Number.isNaN(v) ? null : v.toLocaleString("cs-CZ", { maximumFractionDigits: digits });
const val = (v: number | null | undefined, unit = "", digits = 1) => {
  const n = num(v, digits);
  return n === null ? MISSING : unit ? `${n} ${unit}` : n;
};
export const czDate = (iso: string | null | undefined) => {
  if (!iso) return MISSING;
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${Number(d)}. ${Number(m)}. ${y}`;
};

const SEVERITY_CS: Record<string, string> = { none: "bez OSA (AHI < 5/h)", mild: "lehká (AHI 5–14,9/h)", moderate: "středně těžká (AHI 15–29,9/h)", severe: "těžká (AHI ≥ 30/h)" };
const ADHERENCE_CS: Record<string, string> = { good: "dobrá", risk: "riziková", poor: "nedostatečná" };
const ENTITLEMENT_CS: Record<string, string> = { maska: "maska", hadice: "hadice", filtry: "filtry", filtr: "filtr", zvlhcovac: "zvlhčovač", pristroj: "kontrola přístroje" };

/** Řádky ve tvaru „Popisek: hodnota“ zarovnané pro neproporcionální písmo. */
function lines(rows: [string, string][]): string {
  const w = Math.max(...rows.map(([k]) => k.length));
  return rows.map(([k, v]) => `${(k + ":").padEnd(w + 1)} ${v}`).join("\n");
}

type Gen = {
  kind: string; group: string; title: string | ((o: DocOptions) => string); source: string; mono?: boolean;
  /** Co jde u bloku nastavit (období, podrobnost, počet položek). */
  config?: OptionKey[];
  text: (s: DocSources) => string | null;
};

// Pořadí = pořadí v nabídce. `text` vrací null, když blok pro pacienta nedává smysl (např. bez přístroje).
const GENERATORS: Gen[] = [
  {
    kind: "identifikace", group: "Pacient", title: "Pacient", source: "registr pacientů",
    text: ({ patient: p }) => p.name
      ? [`${p.name} (${p.display})`, `RČ: ${p.rc ?? "údaj chybí"}`, `Datum narození: ${p.birth_date ? czDate(p.birth_date) : "údaj chybí"}`].join("\n")
      : `${p.display}\nJméno a RČ: údaj chybí.`,
  },
  {
    kind: "diagnozy", group: "Pacient", title: "Diagnózy", source: "Condition",
    text: ({ patient: p }) => {
      const list = p.conditions.length ? p.conditions : p.dg ? [{ code: p.dg.code, text: p.dg.text, onset: null, note: null }] : [];
      if (!list.length) return MISSING;
      return list.map((c) => `- ${c.code} ${c.text}${c.onset ? ` (od ${czDate(c.onset)})` : ""}${c.note ? `, ${c.note}` : ""}`).join("\n");
    },
  },
  {
    kind: "medikace", group: "Pacient", title: "Medikace", source: "MedicationStatement",
    text: ({ patient: p }) => (p.medications.length
      ? p.medications.map((m) => `- ${m.text}${m.dosage ? `, ${m.dosage}` : ""}${m.atc ? ` (ATC ${m.atc})` : ""}`).join("\n")
      : MISSING),
  },
  {
    kind: "antropometrie", group: "Pacient", title: "Antropometrie", source: "Observation (vital-signs)",
    mono: true,
    text: ({ patient: p }) => {
      const a = p.anthropometry ?? {};
      return lines([
        ["Výška", val(a.height_cm, "cm", 0)],
        ["Váha", val(a.weight_kg, "kg")],
        ["BMI", val(a.bmi, "kg/m²")],
        ["Obvod krku", val(a.neck_cm, "cm")],
        ["Obvod pasu", val(a.waist_cm, "cm")],
        ["Obvod boků", val(a.hip_cm, "cm")],
        ["Poměr pas/boky", val(a.waist_hip_ratio, "", 2)],
        ["Poměr pas/výška", val(a.waist_height_ratio, "", 2)],
        ["Krevní tlak", a.bp_sys && a.bp_dia ? `${a.bp_sys}/${a.bp_dia} mmHg` : "údaj chybí"],
        ["Tepová frekvence", val(a.heart_rate, "/min", 0)],
        ["Měřeno", czDate(a.date)],
      ]);
    },
  },
  {
    kind: "ess", group: "Dotazníky a diagnostika", title: "Epworthská škála spavosti (ESS)", source: "QuestionnaireResponse, Observation ess-total",
    config: ["detail", "rows"],
    text: ({ patient: p, obs, opts }) => {
      const pts = obs?.["ess-total"] ?? [];
      const last = pts.at(-1);
      const score = last?.value ?? p.ess_last;
      if (score === null || score === undefined) return `Skóre ESS: ${MISSING}`;
      const head = `Skóre ESS: ${score}/24 bodů${last ? ` (${czDate(last.date)})` : ""}${score > 10 ? ", nadměrná denní spavost (> 10)" : ""}.`;
      const n = opts?.rows ?? pick(opts, { brief: 0, standard: 5, full: pts.length });
      const hist = n > 0 ? pts.slice(-n) : [];
      if (hist.length < 2) return head;
      return `${head}\nVývoj: ${hist.map((x) => `${czDate(x.date)} ${x.value}`).join(" → ")}.`;
    },
  },
  {
    kind: "diagnostika", group: "Dotazníky a diagnostika", title: "Výsledky spánkové diagnostiky", source: "DiagnosticReport, Observation ahi",
    mono: true, config: ["detail", "rows"],
    text: ({ patient: p, obs, opts }) => {
      const all = (obs?.ahi ?? []).filter((x) => x.source !== "PAP");
      const diag = opts?.rows != null ? all.slice(-opts.rows) : opts?.detail === "brief" ? all.slice(-1) : all;
      const rows: [string, string][] = diag.length
        ? diag.map((x) => [`AHI ${x.source} ${czDate(x.date)}`, `${num(x.value)} /h`])
        : [["AHI diagnostické", val(p.ahi_diag, "/h")]];
      rows.push(["Tíže OSA", p.severity ? SEVERITY_CS[p.severity] ?? p.severity : MISSING]);
      return lines(rows);
    },
  },
  {
    kind: "pristroj", group: "PAP terapie", title: "PAP přístroj", source: "Device, DeviceUseStatement",
    mono: true,
    text: ({ patient: p }) => {
      const d = p.device;
      if (!d) return null;
      const settings = Object.entries(d.settings ?? {}).map(([k, v]) => `${k} ${v}`).join(", ");
      return lines([
        ["Přístroj", `${d.manufacturer} ${d.model}`],
        ["Režim", d.mode || MISSING],
        ["Nastavení", settings || MISSING],
        ["Zapůjčen od", czDate(d.issued)],
        ["Výrobní číslo", d.serial ?? MISSING],
      ]);
    },
  },
  {
    kind: "pap30", group: "PAP terapie", title: (o) => `Data z přístroje (posledních ${o.days} ${nightsCs(o.days)})`, source: "data z cloudu přístroje (Observation)",
    mono: true, config: ["days", "detail"],
    text: ({ summary: s, opts }) => {
      if (!s) return null;
      const brief: [string, string][] = [
        ["Noci ≥ 4 h", `${s.nights_ge4h} z ${s.nights_total} (${num(s.pct_ge4h)} %)`],
        ["Průměr užití", val(s.avg_usage_h_all, "h")],
        ["Reziduální AHI", val(s.ahi_mean, "/h")],
      ];
      if (opts?.detail === "brief") return lines(brief);
      const rows: [string, string][] = [
        ["Období", `posledních ${s.days} ${nightsCs(s.days)}`],
        ["Noci s daty", `${s.nights_total}, použito ${s.nights_used}`],
        ["Noci ≥ 4 h", `${s.nights_ge4h} (${num(s.pct_ge4h)} %)`],
        ["Adherence", s.category ? ADHERENCE_CS[s.category] ?? s.category : MISSING],
        ["Průměr užití", `${val(s.avg_usage_h_all, "h")} (v nocích s užitím ${val(s.avg_usage_h_used, "h")})`],
        ["Reziduální AHI", val(s.ahi_mean, "/h")],
        ["Únik P95", val(s.leak_p95_l_min, "l/min")],
        ["Tlak medián", val(s.pressure_median_cmh2o, "cm H2O")],
      ];
      if (opts?.detail === "full" && s.excused_nights?.length) rows.push(["Omluvené noci", `${s.excused_nights.length} (nemoc, do adherence se nepočítají)`]);
      return lines(rows);
    },
  },
  {
    kind: "noci", group: "PAP terapie", title: (o) => `Užívání po nocích (posledních ${nightRows(o)})`, source: "data z cloudu přístroje (Observation)", mono: true,
    config: ["days", "detail", "rows"],
    text: ({ nights, opts }) => {
      const last = nights.slice(-nightRows(opts ?? DEFAULT_OPTIONS));
      if (!last.length) return null;
      return monoTable({
        key: "noci", title: "Noc po noci",
        columns: ["Datum", "Užití h", "AHI /h", "Únik P95 l/min", "Tlak cm H2O"],
        rows: last.map((n) => [czDate(n.date), n.usage_h, n.ahi, n.leak_p95_l_min, n.pressure_median_cmh2o]),
      });
    },
  },
  {
    kind: "rezidualni-ahi", group: "PAP terapie", title: "Účinnost léčby", source: "Observation ahi (diagnostika vs. PAP)",
    text: ({ patient: p, summary: s }) => {
      if (!p.on_pap && !s) return null;
      const before = p.ahi_diag;
      const after = s?.ahi_mean ?? p.ahi_residual;
      return `AHI při diagnostice ${val(before, "/h")}, reziduální AHI na PAP ${val(after, "/h")}.`;
    },
  },
  {
    kind: "varovani", group: "Sledování", title: "Upozornění systému", source: "pravidla sledování (docs/05 §4.4)",
    text: ({ patient: p }) => (p.alerts.length ? p.alerts.map((a) => `- ${alertLabel(a.code)}: ${a.text}`).join("\n") : "Bez aktivních upozornění."),
  },
  {
    kind: "naroky", group: "Sledování", title: "Nárok na komponenty", source: "pravidla úhrad (docs/05)",
    text: ({ patient: p }) => {
      if (!p.entitlements) return null;
      const e = Object.entries(p.entitlements);
      if (!e.length) return null;
      return e.map(([k, v]) => `- ${ENTITLEMENT_CS[k] ?? k}: ${v.entitled_now ? "nárok nyní" : `nárok od ${czDate(v.due)}`}`).join("\n");
    },
  },
  {
    kind: "vzp", group: "Sledování", title: "Signální kód VZP (návrh)", source: "výpočet z adherence (docs/05 §4.5)",
    text: ({ patient: p, summary: s }) => {
      const c = s?.vzp_code ?? p.vzp_code;
      return c ? `${c.code} ${c.text} (návrh systému, potvrzuje lékař)` : null;
    },
  },
  {
    kind: "kontrola", group: "Sledování", title: "Příští kontrola", source: "plán kontrol",
    text: ({ patient: p }) => `Příští kontrola: ${czDate(p.next_visit)}.`,
  },
  {
    kind: "casova-osa", group: "Sledování", title: "Průběh péče", source: "časová osa pacienta",
    config: ["detail", "rows"],
    text: ({ timeline, opts }) => (timeline.length
      ? timeline.slice(0, opts?.rows ?? pick(opts, { brief: 5, standard: 10, full: timeline.length })).map((e) => `- ${czDate(e.date)} ${e.title}${e.summary ? `: ${e.summary}` : ""}`).join("\n")
      : null),
  },
];

/** Kolik nocí ukázat v tabulce noc po noci: stručně týden, běžně 14, podrobně celé období (vždy nejvýš období). */
function nightRows(o: DocOptions): number {
  return Math.min(o.days, o.rows ?? pick(o, { brief: 7, standard: 14, full: o.days }));
}

/** Co jde u bloku daného druhu nastavit (prázdné = blok nemá volby). */
export const blockConfig = (kind: string): OptionKey[] => GENERATORS.find((g) => g.kind === kind)?.config ?? [];

/** Text a nadpis jednoho bloku z dat pro dané nastavení (null = pro pacienta nedává smysl). */
export function renderBlock(kind: string, s: DocSources, o: DocOptions): { title: string; text: string } | null {
  const g = GENERATORS.find((x) => x.kind === kind);
  if (!g) return null;
  const text = g.text({ ...s, opts: o });
  if (text === null) return null;
  return { title: typeof g.title === "function" ? g.title(o) : g.title, text };
}

let seq = 0;
export const newUid = () => `b${Date.now().toString(36)}${(seq++).toString(36)}`;

/** Všechny bloky, které lze z dat pacienta vložit (bez těch, které pro něj nedávají smysl). */
export function availableBlocks(s: DocSources): DocBlock[] {
  const out: DocBlock[] = [];
  for (const g of GENERATORS) {
    const text = g.text(s);
    if (text === null) continue;
    const title = typeof g.title === "function" ? g.title(s.opts ?? DEFAULT_OPTIONS) : g.title;
    out.push({ uid: g.kind, kind: g.kind, title, text, source: g.source, group: g.group, mono: g.mono });
  }
  s.tables.forEach(({ reportTitle, table }, i) => {
    out.push({
      uid: `tab-${i}`, kind: `tabulka:${table.key}`, title: table.title, text: monoTable(table).split("\n").slice(1).join("\n"),
      source: reportTitle, group: "Tabulky z vyšetření", mono: true,
    });
  });
  return out;
}

export const freeBlock = (title = "Volný text"): DocBlock =>
  ({ uid: newUid(), kind: "volny", title, text: "", source: "napsal lékař", group: "Vlastní" });

/** Předvolby: kterými bloky dokument začne. Lékař pak bloky přidá, přesune nebo smaže. */
export const PRESETS: { id: string; label: string; kinds: string[]; free: string[] }[] = [
  { id: "prazdny", label: "Prázdný dokument", kinds: ["identifikace"], free: [] },
  { id: "kontrola", label: "Kontrola PAP", kinds: ["identifikace", "diagnozy", "ess", "pristroj", "pap30", "rezidualni-ahi", "naroky", "vzp", "kontrola"], free: ["Subjektivně", "Závěr a doporučení"] },
  { id: "pl", label: "Zpráva pro praktického lékaře", kinds: ["identifikace", "diagnozy", "diagnostika", "pristroj", "rezidualni-ahi", "kontrola"], free: ["Závěr a doporučení"] },
  { id: "diagnostika", label: "Výsledky diagnostiky", kinds: ["identifikace", "antropometrie", "ess", "diagnostika", "tabulka:*"], free: ["Závěr"] },
];

export function fromPreset(presetId: string, available: DocBlock[]): DocBlock[] {
  const p = PRESETS.find((x) => x.id === presetId) ?? PRESETS[0];
  const picked: DocBlock[] = [];
  for (const k of p.kinds) {
    const matches = k === "tabulka:*" ? available.filter((b) => b.kind.startsWith("tabulka:")) : available.filter((b) => b.kind === k);
    for (const b of matches) picked.push({ ...b, uid: newUid() });
  }
  return [...picked, ...p.free.map((t) => freeBlock(t))];
}

/** Text celého dokumentu pro vložení do NIS (neproporcionální písmo). */
export function composeDocument(title: string, date: string, blocks: DocBlock[]): string {
  const parts = [title.trim() || "Lékařská zpráva", `Datum: ${czDate(date)}`, ""];
  for (const b of blocks) {
    const text = b.text.trim();
    if (!text && b.kind === "volny") continue;
    parts.push(`${b.title.trim()}:`, text || MISSING, "");
  }
  return parts.join("\n").trimEnd() + "\n";
}
