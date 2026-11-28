// Epworthská škála spavosti (ESS) – položky přesně podle formuláře FN Brno 4-1051/26/1.
// Stejná logika je v pi/backend/app/domain/ess.py (zdroj pravdy, s testy).
// Prahy interpretace: docs/05_FHIR_MODEL.md §4.1.

export const ESS_ANSWERS = [
  { value: 0, label: "nikdy bych nedřímal/a, neusínal/a" },
  { value: 1, label: "slabá pravděpodobnost dřímoty, spánku" },
  { value: 2, label: "střední pravděpodobnost dřímoty, spánku" },
  { value: 3, label: "značná pravděpodobnost dřímoty, spánku" },
] as const;

export const ESS_ITEMS = [
  { linkId: "ess-1", text: "Četba vsedě" },
  { linkId: "ess-2", text: "Sledování televize" },
  { linkId: "ess-3", text: "Nečinné sezení na veřejném místě" },
  { linkId: "ess-4", text: "Při hodinové jízdě jako spolujezdec" },
  { linkId: "ess-5", text: "Při odpoledním ležení, když to okolnosti dovolují" },
  { linkId: "ess-6", text: "Při hovoru vsedě" },
  { linkId: "ess-7", text: "Vsedě, v klidu, po jídle bez alkoholu" },
  { linkId: "ess-8", text: "V automobilu stojícím několik minut v dopravní zácpě" },
] as const;

export type EssAnswers = Record<(typeof ESS_ITEMS)[number]["linkId"], 0 | 1 | 2 | 3>;

export function essTotal(answers: Partial<EssAnswers>): number | null {
  let sum = 0;
  for (const item of ESS_ITEMS) {
    const v = answers[item.linkId];
    if (v === undefined || v === null) return null; // neúplný dotazník = žádné skóre
    sum += v;
  }
  return sum;
}

export function essInterpretation(total: number): { code: string; label: string } {
  if (total <= 5) return { code: "normal-low", label: "Nižší normální denní spavost" };
  if (total <= 10) return { code: "normal-high", label: "Vyšší normální denní spavost" };
  if (total <= 12) return { code: "eds-mild", label: "Lehká nadměrná denní spavost" };
  if (total <= 15) return { code: "eds-moderate", label: "Střední nadměrná denní spavost" };
  return { code: "eds-severe", label: "Těžká nadměrná denní spavost" };
}

export function bmi(heightCm: number, weightKg: number): number | null {
  if (!heightCm || !weightKg || heightCm < 50 || heightCm > 250 || weightKg < 20 || weightKg > 350) return null;
  const m = heightCm / 100;
  return Math.round((weightKg / (m * m)) * 10) / 10;
}

/** Poměr pas/boky a pas/výška (2 desetinná místa); stejný výpočet jako backend (domain/ess.py). */
export const ratio = (a: number | null, b: number | null): number | null =>
  a && b ? Math.round((a / b) * 100) / 100 : null;
