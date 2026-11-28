// Tvary odpovědí API (docs/04 §5). Zdroj pravdy: shared/contracts/examples/*.json.
export type Severity = "none" | "mild" | "moderate" | "severe" | null;
export type AdherenceCategory = "good" | "risk" | "poor" | "insufficient" | null;

export type AlertShort = { code: string; severity: "high" | "medium" | "low"; text: string };
export type Alert = AlertShort & {
  id: string;
  patient_id: string;
  patient_display: string;
  patient_name?: string | null;
  evidence: Record<string, unknown>;
  created_at: string;
  status: "open" | "acknowledged";
};

export type PatientRow = {
  id: string;
  display: string;
  /** Jméno a příjmení, RČ a datum narození: personál je v aplikaci vidí (v demu fiktivní osoby). */
  name?: string | null;
  rc?: string | null;
  birth_date?: string | null;
  sex: string;
  age: number | null;
  dg: { code: string; text: string } | null;
  severity: Severity;
  ahi_diag: number | null;
  ahi_residual: number | null;
  ess_last: number | null;
  ess_delta: number | null;
  on_pap: boolean;
  new_on_pap?: boolean;
  adherence_30d_pct: number | null;
  adherence_category: AdherenceCategory;
  alerts: AlertShort[];
  next_visit: string | null;
};

export type PatientDetail = PatientRow & {
  conditions: { code: string; text: string; onset: string | null; note: string | null }[];
  medications: { text: string; atc: string | null; dosage: string | null }[];
  device: { manufacturer: string; model: string; serial: string | null; mode: string; settings: Record<string, string>; issued: string } | null;
  anthropometry: { height_cm?: number; weight_kg?: number; bmi?: number; neck_cm?: number; waist_cm?: number; hip_cm?: number;
    waist_hip_ratio?: number; waist_height_ratio?: number; bp_sys?: number; bp_dia?: number; heart_rate?: number; date?: string } | null;
  entitlements: Record<string, { due: string; entitled_now: boolean }> | null;
  pap_plan?: import("@/components/pap-plan").PlanVisit[] | null; // plán kontrol na PAP (3 měsíce, rok, 2 roky)
  vzp_code: { code: string; text: string } | null;
};

export type TimelineEvent = { date: string; kind: string; title: string; summary: string | null; fhir_ref: string };
export type Night = { date: string; usage_h: number | null; ahi: number | null; leak_p95_l_min: number | null; pressure_median_cmh2o: number | null; humidifier: boolean | null };
export type PapSummary = {
  days: number; nights_total: number; nights_used: number; nights_ge4h: number; pct_ge4h: number; category: AdherenceCategory;
  avg_usage_h_all: number; avg_usage_h_used: number; ahi_mean: number | null; leak_p95_l_min: number | null;
  pressure_median_cmh2o: number | null; vzp_code: { code: string; text: string };
  excused_nights?: string[]; // noci omluvené pro nemoc (docs/28 §F4), do adherence se nepočítají
};
export type Series = Record<string, { date: string; value: number; unit: string; source: string }[]>;
export type Table = { key: string; title: string; columns: string[]; rows: (string | number | null)[][] };
export type ImportPreview = {
  id: string; kind: string; status: string; patient_id: string | null; study_type?: string; recording_date?: string | null;
  match: { method: string; confidence: number; candidates?: string[] };
  tables: Table[]; values: Record<string, number | null>; conclusion?: string | null;
  warnings: { code: string; severity: string; text: string }[];
  source: { filename: string; extraction: string };
};
export type Section = { key: string; title: string; text: string; ai: boolean; edited: boolean };
export type Report = {
  id: string; patient_id: string; template: string; status: "draft" | "final"; title: string; display?: string;
  sections: Section[]; tables: Table[]; text_mono: string; warnings: unknown[];
  provenance: { sources: string[]; ai_model: string | null };
};
export type Overview = {
  today?: string; patients: number; on_pap: number; new_on_pap?: number;
  severity: Record<string, number>; adherence: Record<string, number>; ess_mean_change: number | null; open_alerts: number;
};
