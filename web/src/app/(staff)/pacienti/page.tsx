"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AdherenceBadge, Card, ErrorBox, Loading, Pill, SeverityBadge } from "@/components/ui";
import { api, czDate, fmt } from "@/lib/api";
import type { PatientRow } from "@/lib/types";

export default function Patients() {
  const [rows, setRows] = useState<PatientRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [only, setOnly] = useState<"all" | "alerts" | "new">("all");
  useEffect(() => {
    api<PatientRow[]>("/patients").then(setRows).catch((e: Error) => setError(e.message));
  }, []);

  const shown = useMemo(
    () =>
      (rows ?? []).filter(
        (r) =>
          r.display.toLowerCase().includes(q.toLowerCase()) &&
          (only === "all" || (only === "alerts" ? r.alerts.length > 0 : r.new_on_pap)),
      ),
    [rows, q, only],
  );

  return (
    <div className="space-y-4">
      <h1 className="text-3xl font-semibold">Pacienti</h1>
      <div className="flex flex-wrap gap-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Hledat (např. S001)"
          aria-label="Hledat pacienta"
          className="min-h-11 flex-1 rounded-xl border border-line bg-white px-4"
        />
        {(["all", "alerts", "new"] as const).map((k) => (
          <button
            key={k}
            onClick={() => setOnly(k)}
            aria-pressed={only === k}
            className={`min-h-11 rounded-xl px-4 ${only === k ? "bg-primary text-white" : "bg-white ring-1 ring-line"}`}
          >
            {{ all: "Všichni", alerts: "S varováním", new: "Nováčci (30 dní)" }[k]}
          </button>
        ))}
      </div>
      <ErrorBox error={error} />
      <Card>
        {!rows ? (
          <Loading />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="text-sm text-muted">
                <tr>
                  <th className="py-2">Pacient</th>
                  <th>Tíže</th>
                  <th>AHI dg → na léčbě</th>
                  <th>ESS</th>
                  <th>Adherence 30 dní</th>
                  <th>Varování</th>
                  <th>Kontrola</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id} className="border-t border-line">
                    <td className="py-3 font-medium">
                      <Link href={`/pacienti/${r.id}`} className="inline-flex min-h-11 items-center text-primary hover:underline">
                        {r.display}
                      </Link>
                      {r.new_on_pap && <Pill className="ml-2 bg-primary-soft text-primary">nováček</Pill>}
                    </td>
                    <td>
                      <SeverityBadge s={r.severity} />
                    </td>
                    <td className="tabular-nums">
                      {fmt(r.ahi_diag)} → {fmt(r.ahi_residual)}
                    </td>
                    <td className="tabular-nums">
                      {r.ess_last ?? "–"}
                      {r.ess_delta !== null && (
                        <span className="text-sm text-muted">
                          {" "}
                          ({r.ess_delta > 0 ? "+" : ""}
                          {r.ess_delta})
                        </span>
                      )}
                    </td>
                    <td>
                      <AdherenceBadge c={r.adherence_category} pct={r.adherence_30d_pct} />
                    </td>
                    <td>
                      {r.alerts.length ? (
                        <Pill
                          className={
                            r.alerts.some((a) => a.severity === "high")
                              ? "bg-red-50 text-red-800"
                              : "bg-amber-50 text-amber-800"
                          }
                        >
                          {r.alerts.length}
                        </Pill>
                      ) : (
                        <span className="text-muted">–</span>
                      )}
                    </td>
                    <td className="text-sm">{czDate(r.next_visit)}</td>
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
