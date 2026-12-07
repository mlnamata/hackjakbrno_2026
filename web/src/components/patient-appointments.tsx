"use client";

// Termíny pacienta v jeho aplikaci (#72), jen čtení: objednané kontroly a vyšetření z kalendáře ambulance,
// zrušené termíny zůstanou viditelné se stavem. Bez interních poznámek personálu.
import { useEffect, useState } from "react";

type Appt = { start: string; end: string; title: string; place: string; status: string; confirmation: string | null };

const WEEKDAY = ["neděle", "pondělí", "úterý", "středa", "čtvrtek", "pátek", "sobota"];

function when(iso: string): string {
  const [d, t] = iso.split("T");
  const [y, m, dd] = d.split("-").map(Number);
  const wd = WEEKDAY[new Date(y, m - 1, dd).getDay()];
  return `${wd} ${dd}. ${m}. ${y} v ${Number(t.slice(0, 2))}:${t.slice(3, 5)}`;
}

export function PatientAppointments({ token }: { token: string }) {
  const [rows, setRows] = useState<Appt[] | null>(null);
  useEffect(() => {
    let on = true;
    fetch(`/api/v1/patient-app/${encodeURIComponent(token)}/appointments`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : [])).then((d) => { if (on) setRows(d); }).catch(() => { if (on) setRows([]); });
    return () => { on = false; };
  }, [token]);
  if (!rows || rows.length === 0) return null; // bez termínu karta nepřekáží (další kontrola je níže)
  return (
    <section className="rounded-2xl border border-line bg-white shadow-[var(--shadow-card)] p-5" data-testid="app-appointments">
      <h2 className="text-lg font-bold">Moje termíny</h2>
      <ul className="mt-2 flex flex-col divide-y divide-line">
        {rows.map((a) => {
          const cancelled = a.status === "cancelled";
          return (
            <li key={a.start + a.title} className="py-3">
              <p className={`text-[17px] font-semibold ${cancelled ? "text-muted line-through" : ""}`}>{when(a.start)}</p>
              <p className="text-[16px]">{a.title} · {a.place}</p>
              {cancelled && <p className="mt-1 text-[16px] font-semibold text-red-700">Termín byl zrušen. Pro nový termín zavolejte prosím do ambulance.</p>}
              {!cancelled && a.confirmation === "confirmed" && <p className="mt-1 text-[16px] text-emerald-700">Účast jste potvrdil(a).</p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
