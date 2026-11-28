"use client";

// Fulltextové (sémantické) hledání ve zprávách, GET /search/reports. Sestře API vrací 403, karta se pak nevykreslí.
import Link from "next/link";
import { useState } from "react";
import { Button, Card, Empty, ErrorBox } from "@/components/ui";
import { ApiError, api, czDate } from "@/lib/api";

type Hit = { id: string; patient_id: string; patient_display: string; source: string; date: string | null; title: string; text: string; score: number };
type Result = { engine: string; model: string; query: string; results: Hit[] };

export function ReportSearch() {
  const [q, setQ] = useState("");
  const [res, setRes] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [denied, setDenied] = useState(false);
  if (denied) return null;

  async function run(e: React.FormEvent) {
    e.preventDefault();
    if (q.trim().length < 2) return;
    setBusy(true); setError(null);
    try { setRes(await api<Result>(`/search/reports?q=${encodeURIComponent(q.trim())}&top=8`)); }
    catch (err) {
      if (err instanceof ApiError && err.status === 403) setDenied(true);
      else setError(err instanceof Error ? err.message : String(err));
    } finally { setBusy(false); }
  }

  return (
    <Card title="Hledání ve zprávách" description="Sémantické hledání podle významu, ne jen podle přesného slova.">
      <form onSubmit={run} className="flex flex-wrap gap-2" role="search">
        <label htmlFor="report-q" className="sr-only">Hledaný text</label>
        <input id="report-q" value={q} onChange={(e) => setQ(e.target.value)} minLength={2} maxLength={300} placeholder="např. reziduální AHI nad 10, únik masky"
          className="h-11 min-w-0 flex-1 basis-64 rounded-md border border-line bg-white px-3 text-[16px]" />
        <Button type="submit" disabled={busy || q.trim().length < 2}>{busy ? "Hledám…" : "Hledat"}</Button>
      </form>
      <div className="mt-3"><ErrorBox error={error} /></div>
      {res && (res.results.length === 0 ? <Empty>Nic nenalezeno.</Empty> : (
        <ul className="mt-3 divide-y divide-line">
          {res.results.map((h) => (
            <li key={h.id} className="py-3">
              <p className="flex flex-wrap items-baseline gap-x-3">
                <Link href={`/pacienti/${h.patient_id}`} className="font-semibold text-primary hover:underline">{h.patient_display}</Link>
                <span className="text-[0.88rem] text-muted">{h.title}{h.date ? `, ${czDate(h.date)}` : ""}</span>
                <span className="ml-auto text-[0.82rem] tabular-nums text-muted" title="Podobnost">{h.score.toLocaleString("cs-CZ")}</span>
              </p>
              <p className="mt-1 line-clamp-3 text-[0.95rem] text-foreground/80">{h.text}</p>
            </li>
          ))}
        </ul>
      ))}
    </Card>
  );
}
