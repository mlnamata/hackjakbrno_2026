"use client";

// Karty v detailu pacienta nad existujícími endpointy: objednávky pomůcek, noční protokoly PSG a stav e-mailu.
// Karta se nevykreslí, když data nejsou (prázdný seznam) nebo je backend nevrátí; nic z toho není nutné pro hlavní tok.
import Link from "next/link";
import { useEffect, useState } from "react";
import { Card, Pill } from "@/components/ui";
import { api, czDate } from "@/lib/api";

export type OrderRow = {
  id: string; patient_id: string; patient_display?: string; created_at: string; created_by?: string;
  items?: { code: string; qty?: number; size?: string | null; label?: string }[];
  status?: string; provider?: string; external_id?: string | null; detail?: string;
  poukazy?: { id: number | string; number: string; code: string; label: string; state: string }[];
};

export const ORDER_STATUS_CS: Record<string, string> = { sent: "odesláno", draft: "koncept", failed: "selhalo", cancelled: "zrušeno" };
export const itemsText = (o: OrderRow) => (o.items ?? []).map((i) => `${i.label ?? i.code}${i.qty && i.qty > 1 ? ` ×${i.qty}` : ""}${i.size ? ` (${i.size})` : ""}`).join(", ") || "údaj chybí";

export function PatientOrdersCard({ patientId }: { patientId: string }) {
  const [rows, setRows] = useState<OrderRow[] | null>(null);
  useEffect(() => { api<OrderRow[]>(`/patients/${encodeURIComponent(patientId)}/orders`).then(setRows).catch(() => setRows([])); }, [patientId]);
  if (!rows?.length) return null;
  return (
    <Card title="Objednávky pomůcek" description="Poslední objednávky přes ePoukaz.">
      <ul className="divide-y divide-line">
        {rows.slice(0, 5).map((o) => (
          <li key={o.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-2.5">
            <span className="w-24 shrink-0 text-[0.88rem] tabular-nums text-muted">{czDate(o.created_at)}</span>
            <span className="min-w-0 flex-1 basis-56">{itemsText(o)}</span>
            <Pill tone={o.status === "sent" ? "ok" : "neutral"}>{ORDER_STATUS_CS[o.status ?? ""] ?? o.status ?? "údaj chybí"}</Pill>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[0.9rem]"><Link href="/objednavky" className="font-semibold text-primary hover:underline">Všechny objednávky</Link></p>
    </Card>
  );
}

type ProtocolListItem = { id: string; measured_on: string; exam: string; rows: number; conclusion: string | null };
type ProtocolDetail = {
  id: string; patient_id: string; measured_on: string; exam: string; device?: string; doctor?: string | null; mask_type?: string | null;
  mask_model?: string | null; ventilation?: { mode?: string | null; cpap_pressure?: number | null; ipap?: number | null; epap?: number | null } | null;
  rows?: unknown[]; notes?: string | null; conclusion?: string | null; patient_signed?: boolean; av_consent?: boolean;
};
const EXAM_CS: Record<string, string> = { diagnostika: "Diagnostika", titrace: "Titrace", autonomni: "Autonomní testování", vyzkum: "Výzkum", jine: "Jiné" };
const yn = (b: boolean | undefined) => (b === undefined ? "údaj chybí" : b ? "ano" : "ne");

function ProtocolItem({ p }: { p: ProtocolListItem }) {
  const [d, setD] = useState<ProtocolDetail | null>(null);
  const [err, setErr] = useState(false);
  const v = d?.ventilation;
  return (
    <li>
      <details onToggle={(e) => { if ((e.currentTarget as HTMLDetailsElement).open && !d && !err) api<ProtocolDetail>(`/psg-protocols/${encodeURIComponent(p.id)}`).then(setD).catch(() => setErr(true)); }}>
        <summary className="flex min-h-11 cursor-pointer flex-wrap items-baseline gap-x-4 gap-y-1 py-2">
          <span className="w-24 shrink-0 text-[0.88rem] tabular-nums text-muted">{czDate(p.measured_on)}</span>
          <span className="font-semibold">{EXAM_CS[p.exam] ?? p.exam}</span>
          <span className="text-[0.9rem] text-muted">{p.rows} nočních zápisů</span>
        </summary>
        <div className="pb-3 pl-2 text-[0.95rem]">
          {err ? <p className="text-muted">Protokol se nepodařilo načíst.</p> : !d ? <p className="text-muted">Načítám…</p> : (
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5">
              <dt className="text-muted">Přístroj / lékař</dt><dd>{d.device ?? "údaj chybí"} / {d.doctor ?? "údaj chybí"}</dd>
              <dt className="text-muted">Maska</dt><dd>{[d.mask_type, d.mask_model].filter(Boolean).join(" ") || "údaj chybí"}</dd>
              <dt className="text-muted">Ventilace</dt>
              <dd>{v?.mode ? `${v.mode}${v.cpap_pressure != null ? ` ${v.cpap_pressure} cm H₂O` : ""}${v.ipap != null ? ` IPAP ${v.ipap}` : ""}${v.epap != null ? ` EPAP ${v.epap}` : ""}` : "údaj chybí"}</dd>
              <dt className="text-muted">Souhlas s AV záznamem / podpis</dt><dd>{yn(d.av_consent)} / {yn(d.patient_signed)}</dd>
              <dt className="text-muted">Závěr technika</dt><dd>{d.conclusion || "údaj chybí"}</dd>
              {d.notes && <><dt className="text-muted">Poznámky</dt><dd>{d.notes}</dd></>}
            </dl>
          )}
        </div>
      </details>
    </li>
  );
}

export function PatientPsgProtocols({ patientId }: { patientId: string }) {
  const [rows, setRows] = useState<ProtocolListItem[] | null>(null);
  useEffect(() => { api<ProtocolListItem[]>(`/patients/${encodeURIComponent(patientId)}/psg-protocols`).then(setRows).catch(() => setRows([])); }, [patientId]);
  if (!rows?.length) return null;
  return (
    <Card title="Noční protokoly (PSG)" description="Rozklikněte protokol pro podrobnosti.">
      <ul className="divide-y divide-line">{rows.map((p) => <ProtocolItem key={p.id} p={p} />)}</ul>
    </Card>
  );
}

type EmailStatus = { has_email: boolean; verified: boolean; unsubscribed: boolean; masked: string | null };

export function PatientEmailCard({ patientId }: { patientId: string }) {
  const [s, setS] = useState<EmailStatus | null>(null);
  useEffect(() => { api<EmailStatus>(`/patients/${encodeURIComponent(patientId)}/email`).then(setS).catch(() => setS(null)); }, [patientId]);
  if (!s) return null;
  return (
    <Card title="E-mailová upozornění">
      {!s.has_email ? <p className="text-muted">Pacient nemá nastavený e-mail.</p> : (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="font-semibold">{s.masked}</span>
          <Pill tone={s.verified ? "ok" : "warn"}>{s.verified ? "ověřený" : "neověřený"}</Pill>
          <Pill tone={s.unsubscribed ? "bad" : "ok"}>{s.unsubscribed ? "odhlášen z upozornění" : "souhlas udělen"}</Pill>
        </p>
      )}
    </Card>
  );
}
