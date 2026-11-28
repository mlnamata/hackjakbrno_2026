"use client";

// Přehled objednávek pomůcek (GET /orders): pacient, položky, datum, stav, odkaz na pacienta.
import Link from "next/link";
import { useEffect, useState } from "react";
import { Card, Empty, ErrorBox, Loading, PageHeader, Pill } from "@/components/ui";
import { ORDER_STATUS_CS, itemsText, type OrderRow } from "@/components/patient-extras";
import { api, czDate } from "@/lib/api";
import { PatientName } from "@/lib/patient-names";

export default function OrdersPage() {
  const [rows, setRows] = useState<OrderRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api<OrderRow[]>("/orders?limit=100").then(setRows).catch((e: Error) => setError(e.message)); }, []);
  return (
    <div className="space-y-6">
      <PageHeader title="Objednávky" sub="Poslední objednávky pomůcek přes ePoukaz napříč pacienty." />
      <ErrorBox error={error} />
      <Card>
        {!rows ? (error ? null : <Loading />) : rows.length === 0 ? <Empty>Zatím žádné objednávky.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-left text-[0.95rem]">
              <thead><tr className="border-b border-line text-[0.85rem] text-muted">
                <th className="py-2 pr-3 font-semibold">Datum</th><th className="pr-3 font-semibold">Pacient</th><th className="pr-3 font-semibold">Položky</th><th className="pr-3 font-semibold">Stav</th>
              </tr></thead>
              <tbody className="divide-y divide-line">
                {rows.map((o) => (
                  <tr key={o.id}>
                    <td className="whitespace-nowrap py-2 pr-3 tabular-nums">{czDate(o.created_at)}</td>
                    <td className="pr-3"><Link href={`/pacienti/${o.patient_id}`} className="font-semibold text-primary hover:underline"><PatientName id={o.patient_id} display={o.patient_display} /></Link></td>
                    <td className="pr-3">{itemsText(o)}</td>
                    <td className="pr-3"><Pill tone={o.status === "sent" ? "ok" : "neutral"}>{ORDER_STATUS_CS[o.status ?? ""] ?? o.status ?? "údaj chybí"}</Pill></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
