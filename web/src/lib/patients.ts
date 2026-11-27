// Typy dle docs/04 §5.3 (PatientRow). Zdroj: API přes proxy, při výpadku (nebo
// NEXT_PUBLIC_DEMO_OFFLINE=1) vzorová data z kontraktu (shared/contracts/examples).
import mock from "@/mock/patients.json";

export type Severity = "high" | "medium" | "low";

export type Alert = { code: string; severity: Severity; text: string };

export type PatientRow = {
  id: string;
  display: string;
  sex: string;
  age: number;
  dg: { code: string; text: string };
  severity: string | null;
  ahi_diag: number | null;
  ahi_residual: number | null;
  ess_last: number | null;
  ess_delta: number | null;
  on_pap: boolean;
  adherence_30d_pct: number | null;
  adherence_category: "good" | "risk" | "poor" | null;
  alerts: Alert[];
  next_visit: string | null;
};

export type WorklistItem = Alert & { patient: PatientRow };

const ORDER: Record<Severity, number> = { high: 0, medium: 1, low: 2 };

export const SEVERITY_LABEL: Record<Severity, string> = {
  high: "Vysoká",
  medium: "Střední",
  low: "Nízká",
};

export const ALERT_TITLE: Record<string, string> = {
  non_use: "Nepoužívá PAP",
  low_adherence: "Nízká adherence",
  residual_ahi: "Reziduální AHI nad prahem",
  high_leak: "Vysoký únik masky",
  ess_worse: "Zhoršení spavosti (ESS)",
  entitlement_due: "Nárok na komponenty",
  visit_due: "Blíží se kontrola",
  missing_data: "Chybí data z přístroje",
  data_mismatch: "Nesoulad dat",
};

export function buildWorklist(patients: PatientRow[]): WorklistItem[] {
  return patients
    .flatMap((p) => p.alerts.map((a) => ({ ...a, patient: p })))
    .sort(
      (a, b) =>
        ORDER[a.severity] - ORDER[b.severity] ||
        a.patient.id.localeCompare(b.patient.id),
    );
}

export async function loadPatients(): Promise<{ patients: PatientRow[]; source: "api" | "mock" }> {
  const offline = process.env.NEXT_PUBLIC_DEMO_OFFLINE === "1";
  if (!offline) {
    try {
      const r = await fetch("/api/v1/patients", { cache: "no-store" });
      if (r.ok) {
        const body = await r.json();
        const patients = Array.isArray(body) ? body : body.items;
        if (Array.isArray(patients)) return { patients, source: "api" };
      }
    } catch {
      /* spadne na vzorová data */
    }
  }
  return { patients: mock as PatientRow[], source: "mock" };
}

export function daysUntil(iso: string | null, now: Date): number | null {
  if (!iso) return null;
  return Math.round((new Date(iso).getTime() - now.getTime()) / 86_400_000);
}
