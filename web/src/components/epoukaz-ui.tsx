// Sdílené drobnosti ePoukazu (stavy, popisky, typy dat). Názvy stavů a pole odpovídají modulu AMIS*HD (docs/25 §7).
import type { Tone } from "@/components/ui";

export type Epk = {
  id: number; patient_id: string; patient_display?: string; number: string | null; state: string; state_label: string;
  approval: string | null; approval_label: string | null; changed: boolean; issued_at: string | null; created_at: string;
  type: string; type_label: string; item: string; issued_on: string; valid_until: string; workplace: string | null;
  issuer: string | null; actions: string[];
};
export type EpkDoc = {
  type: string; issued_on: string; valid_until: string; note: string | null; temporary: boolean; months_temporary: number | null;
  do_not_substitute: boolean;
  item: { code: string | null; kod_szp: string | null; name: string | null; qty: number; unit: string; group: string | null; size: string | null };
  reimbursement: string; max_reimbursement: number | null; max_price: number | null; max_copay: number | null;
  needs_approval: boolean; needs_dispensary_documents: boolean; request_spec: string | null; justification: string | null;
  reviewer_opinion: string | null; requisition_no: string | null; approval_no: string | null; signal_code_date: string | null;
  device_reg_no: string | null; patient: { notify: string | null; insurance_type: string | null };
  diagnosis: { code: string | null; name: string | null }; issuer: { name: string | null; specialty: string | null; workplace: string | null };
  block_dispensary: boolean; attachments: unknown[];
};
export type EpkDetail = Epk & { doc: EpkDoc; history: { at: string; by: string; text: string; pending?: boolean; rejected?: string }[];
  pending_events: number; sim_events: { actor: string; event: string; label: string }[]; patient_display: string };

const STATE_TONE: Record<string, Tone> = {
  rozpracovany: "neutral", ceka_na_podklady: "warn", predepsany: "info", pripravovany: "info", castecne_vydany: "info",
  plne_vydany: "ok", nedokonceny_vydej: "bad", pripravovane_podklady: "warn", vydejna_dodala_podklady: "warn", zruseny: "neutral",
};
const APPROVAL_TONE: Record<string, Tone> = {
  nevyzaduje: "neutral", ke_schvaleni: "warn", prevzato_zp: "info", dozadani_zp: "bad", schvaleny: "ok", zamitnuty: "bad",
};
export const stateTone = (s: string): Tone => STATE_TONE[s] ?? "neutral";
export const approvalTone = (s: string | null): Tone => (s ? APPROVAL_TONE[s] ?? "neutral" : "neutral");

export const ACTION_LABEL: Record<string, string> = {
  storno: "Storno", vyzadat_podklady: "Vyžádat podklady", podklady_dodany: "Podklady dodány",
  schvaleno_zp: "Schváleno ZP", zamitnuto_zp: "Zamítnuto ZP",
};
export const ITEMS: { code: string; label: string }[] = [
  { code: "maska", label: "maska" }, { code: "filtry", label: "filtry" }, { code: "hadice", label: "hadice" },
  { code: "zvlhcovac", label: "zvlhčovač (komora)" }, { code: "pristroj", label: "PAP přístroj" },
];
export const TYPES: Record<string, string> = { lecebna: "Léčebná/ortopedická pomůcka", foniatricka: "Foniatrická pomůcka", bryle: "Brýle/optická pomůcka" };
export const REIMBURSEMENT: Record<string, string> = { PACIENT: "Pacient (hradí pacient)", UHR1: "Úhrada 1 (základní)", UHR2: "Úhrada 2", UHR3: "Úhrada 3" };
export const ERROR_CS: Record<string, string> = {
  storno_not_allowed: "Storno už není možné (poukaz je schválený nebo ho převzala jiná strana).",
  not_requested_by_insurer: "Podklady lze vyžádat, jen když o ně pojišťovna požádala.",
  dispensary_has_not_delivered: "Výdejna zatím podklady nedodala.", not_in_approval: "Poukaz není ve schvalování.",
  final_state: "Poukaz je v koncovém stavu.", already_issued: "Poukaz už je vystavený.", only_draft_editable: "Upravit jde jen rozpracovaný poukaz.",
};
