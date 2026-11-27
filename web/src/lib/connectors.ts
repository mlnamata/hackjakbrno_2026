// Konektory NIS (docs/04 §5.7). Když backend neodpovídá, běží simulace v prohlížeči
// (jen pro offline demo; označeno v UI), ať stránka Integrace zůstane předvedla.
export type Connector = { id: "nis-a" | "nis-b"; name: string; description: string; active: boolean };
export type InboxItem = {
  id: string; created_at: string; nis: string; patient_id: string; content_type: string;
  payload: unknown; status: string;
};
export type Delivery = { nis: string; status: "delivered" | "queued" | "failed"; content_type: string; delivery_id: string; payload_preview?: string };

const BASE = "/api/v1";
const offline = () => process.env.NEXT_PUBLIC_DEMO_OFFLINE === "1";

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`${BASE}${path}`, { cache: "no-store", ...init });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

// ---- simulace v prohlížeči ----
const LOCAL: Connector[] = [
  { id: "nis-a", name: "NIS-A (AMIS, HL7 v2)", description: "Simulace současného nemocničního systému: HL7 v2.5.1 ORU^R01", active: true },
  { id: "nis-b", name: "NIS-B (FHIR R4)", description: "Simulace budoucího NIS: FHIR transaction", active: false },
];
const localInbox: InboxItem[] = [];

function localSend(nis: "nis-a" | "nis-b"): Delivery {
  const ts = new Date();
  const stamp = ts.toISOString().replace(/\D/g, "").slice(0, 14);
  const id = `sim-${stamp}`;
  const hl7 = [
    `MSH|^~\\&|SOMNOFLOW|SPANKOVE-CENTRUM|AMIS|FNB|${stamp}||ORU^R01|${id}|P|2.5.1|||||||ASCII`,
    "PID|1||S001^^^SOMNOFLOW||S001",
    `OBR|1||${id}|PG^Polygrafie|||${stamp}`,
    "OBX|1|NM|AHI^AHI||38.8|/h|||||F",
    "OBX|2|NM|ESS^ESS||8|{score}|||||F",
    "OBX|3|TX|ZAVER^Závěr||Těžký stupeň OSA, ronchopatie, ESS 8 b.|||||F",
  ].join("\r");
  const fhir = {
    resourceType: "Bundle", type: "transaction",
    entry: [
      { resource: { resourceType: "Composition", status: "preliminary", title: "Zpráva z polygrafického vyšetření", subject: { reference: "Patient/S001" } } },
      { resource: { resourceType: "Observation", code: { text: "AHI" }, valueQuantity: { value: 38.8, unit: "/h" } } },
    ],
  };
  localInbox.unshift({
    id, created_at: ts.toISOString(), nis, patient_id: "S001",
    content_type: nis === "nis-a" ? "x-application/hl7-v2+er7" : "application/fhir+json",
    payload: nis === "nis-a" ? hl7 : fhir, status: "received",
  });
  return { nis, status: "delivered", content_type: localInbox[0].content_type, delivery_id: id };
}

export const api = {
  async list(): Promise<{ data: Connector[]; sim: boolean }> {
    if (!offline()) { try { return { data: await call<Connector[]>("/connectors"), sim: false }; } catch { /* simulace */ } }
    return { data: LOCAL.map((c) => ({ ...c })), sim: true };
  },
  async setActive(nis: string, sim: boolean) {
    if (!sim) return call("/connectors/active", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ nis }) });
    LOCAL.forEach((c) => (c.active = c.id === nis));
  },
  async testSend(nis: "nis-a" | "nis-b", sim: boolean): Promise<Delivery> {
    if (!sim) return call<Delivery>(`/connectors/test-send?nis=${nis}`, { method: "POST" });
    return localSend(nis);
  },
  async inbox(nis: string, sim: boolean): Promise<InboxItem[]> {
    if (!sim) return call<InboxItem[]>(`/sim/${nis}/inbox?limit=20`);
    return localInbox.filter((i) => i.nis === nis);
  },
};
