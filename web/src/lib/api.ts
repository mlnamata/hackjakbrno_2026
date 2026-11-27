// Tenký klient: same-origin /api/v1/* (proxy na Pi), při výpadku nebo
// NEXT_PUBLIC_DEMO_OFFLINE=1 vzorová data z kontraktu (src/mock, kopie shared/contracts/examples).
import type { PatientRow } from "./patients";

export type Result<T> = { data: T | null; source: "api" | "mock" | "none" };

export type Detail = PatientRow & {
  conditions: { code: string; text: string; onset: string | null; note: string | null }[];
  medications: unknown[];
  device: { manufacturer?: string; model: string; mode?: string; settings?: Record<string, string>; issued?: string } | null;
  anthropometry: { height_cm?: number; weight_kg?: number; bmi?: number; neck_cm?: number; date?: string } | null;
  entitlements: Record<string, { due: string | null; entitled_now: boolean }> | null;
  vzp_code: { code: string; text: string } | null;
};
export type TimelineItem = { date: string; kind: string; title: string; summary: string | null; fhir_ref?: string };
export type Obs = { date: string; value: number; unit: string; source: string };
export type Night = { date: string; usage_h: number; ahi: number | null; leak_p95_l_min: number | null; pressure_median_cmh2o: number | null; humidifier: boolean };
export type PapSummary = {
  days: number; nights_total: number; nights_used: number; nights_ge4h: number; pct_ge4h: number;
  category: "good" | "risk" | "poor"; avg_usage_h_all: number; avg_usage_h_used: number;
  ahi_mean: number | null; leak_p95_l_min: number | null; pressure_median_cmh2o: number | null;
  vzp_code: { code: string; text: string } | null;
};

const offline = () => process.env.NEXT_PUBLIC_DEMO_OFFLINE === "1";

async function get<T>(path: string, mock: () => Promise<{ default: unknown }>): Promise<Result<T>> {
  if (!offline()) {
    try {
      const r = await fetch(`/api/v1${path}`, { cache: "no-store" });
      if (r.ok) return { data: (await r.json()) as T, source: "api" };
    } catch {
      /* vzorová data */
    }
  }
  try {
    return { data: (await mock()).default as T, source: "mock" };
  } catch {
    return { data: null, source: "none" };
  }
}

// Vzorová data existují jen pro S001, S002, S011 (shared/contracts/examples).
const has = (id: string, ids: string[]) => ids.includes(id);
const fail = () => Promise.reject(new Error("no mock"));

export const getDetail = (id: string) =>
  get<Detail>(`/patients/${id}`, () =>
    has(id, ["S001", "S002", "S011"]) ? import(`@/mock/patient-${id}.json`) : fail());
export const getTimeline = (id: string) =>
  get<TimelineItem[]>(`/patients/${id}/timeline`, () =>
    has(id, ["S001", "S011"]) ? import(`@/mock/timeline-${id}.json`) : fail());
export const getObservations = (id: string) =>
  get<Record<string, Obs[]>>(`/patients/${id}/observations?code=ess-total,ahi,bmi`, () =>
    has(id, ["S001"]) ? import(`@/mock/observations-${id}.json`) : fail());
export const getNightly = (id: string) =>
  get<Night[]>(`/patients/${id}/pap/nightly?days=90`, () =>
    has(id, ["S002", "S011"]) ? import(`@/mock/pap-nightly-${id}.json`) : fail());
export const getPapSummary = (id: string) =>
  get<PapSummary>(`/patients/${id}/pap/summary?days=30`, () =>
    has(id, ["S002", "S011"]) ? import(`@/mock/pap-summary-${id}.json`) : fail());
