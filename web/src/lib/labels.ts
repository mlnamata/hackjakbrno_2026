// Lidské názvy pro kódy z backendu. V UI se nikdy neukazuje interní kód (docs/24 §3.6).
export const ALERT_LABEL: Record<string, string> = {
  non_use: "Nepoužívá přístroj",
  low_adherence: "Nízká adherence",
  long_sickness: "Dlouhodobá nemoc",
  residual_ahi: "Vysoké reziduální AHI",
  high_leak: "Vysoký únik",
  ess_worse: "Zhoršení ESS",
  entitlement_due: "Nárok na komponenty",
  visit_due: "Blíží se kontrola",
  driving_risk: "Riziko při řízení",
  missing_data: "Chybí data z cloudu",
  data_mismatch: "Nesoulad v datech",
  precheck: "Dotazník před kontrolou",
};

export const alertLabel = (code: string) => ALERT_LABEL[code] ?? code.replace(/_/g, " ");

export const SEVERITY_LABEL = { high: "Vysoká", medium: "Střední", low: "Nízká" } as const;
