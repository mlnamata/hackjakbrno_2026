"use client";

// „Dnes v ambulanci“: dnešní termíny z kalendáře (docs/26). Pacient je pseudonym, proklik vede do kalendáře.
import Link from "next/link";
import { useEffect, useState } from "react";
import { Card, Empty } from "@/components/ui";
import { api } from "@/lib/api";
import { nameOr, usePatientNames } from "@/lib/patient-names";

type Appt = { id: string; patient_id: string; display: string; start: string; end: string; kind_label: string; kind: string; resource: string | null };

export function TodayAppointments({ today }: { today: string | undefined }) {
  const names = usePatientNames();
  const [rows, setRows] = useState<Appt[] | null>(null);
  useEffect(() => {
    if (!today) return;
    let live = true;
    const next = new Date(`${today}T12:00:00`);
    next.setDate(next.getDate() + 1);
    const to = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-${String(next.getDate()).padStart(2, "0")}`;
    api<Appt[]>(`/appointments?from=${today}T00:00&to=${to}T00:00`).then((r) => live && setRows(r.filter((a) => a.start.slice(0, 10) === today)))
      .catch(() => live && setRows([]));
    return () => { live = false; };
  }, [today]);
  if (rows === null) return null;
  const lab = rows.filter((a) => a.kind === "psg" || a.kind === "titrace");
  const amb = rows.filter((a) => !lab.includes(a));
  return (
    <Card title="Dnes v ambulanci" description={`${amb.length} objednaných pacientů${lab.length ? `, dnes v noci ${lab.length} na lůžkách laboratoře` : ""}`}
      actions={<Link href="/kalendar" className="text-[0.92rem] font-semibold text-primary underline">Celý kalendář</Link>}>
      {amb.length === 0 ? <Empty>Dnes není nikdo objednaný.</Empty> : (
        <ul className="divide-y divide-line" data-testid="today-appointments">
          {amb.slice(0, 8).map((a) => (
            <li key={a.id} className="flex flex-wrap items-baseline gap-x-3 py-2">
              <span className="w-12 font-semibold tabular-nums">{a.start.slice(11)}</span>
              <Link href={`/pacienti/${a.patient_id}`} className="font-semibold text-primary underline-offset-2 hover:underline">{nameOr(names, a.patient_id, a.display.split(" · ")[0])}</Link>
              <span className="text-muted">{a.kind_label}{a.resource ? `, ${a.resource}` : ""}</span>
            </li>
          ))}
          {amb.length > 8 && <li className="py-2 text-muted">a dalších {amb.length - 8}, viz kalendář</li>}
        </ul>
      )}
    </Card>
  );
}
