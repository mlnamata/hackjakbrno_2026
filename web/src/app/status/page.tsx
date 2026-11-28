"use client";

// Kostra úvodní stránky: ukazuje, že řetězec Vercel → Pi → FHIR žije.
// Claude-3 ji nahradí dashboardem (issue „Dashboard přehled“).
import Link from "next/link";
import { useEffect, useState } from "react";

type Health = { status: string; fhir: string; version?: string; nis_active?: string };

export default function Home() {
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/v1/health", { cache: "no-store" })
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.detail ?? body.error ?? `HTTP ${r.status}`);
        setHealth(body);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-8 px-4 py-12">
      <header>
        <p className="text-sm font-medium uppercase tracking-wide text-slate-500">Hack jak Brno 2026 · výzva 3</p>
        <h1 className="mt-2 text-4xl font-semibold text-slate-900">SomnoFlow</h1>
        <p className="mt-2 text-lg text-slate-600">
          Jeden datový tok pro spánkovou medicínu: dotazník, diagnostika, PAP terapie, zpráva a výzkum.
        </p>
      </header>

      <section className="rounded-lg border border-slate-200 p-4" aria-live="polite">
        <h2 className="font-medium text-slate-900">Stav systému</h2>
        {!health && !error && <p className="mt-1 text-slate-600">Ověřuji backend…</p>}
        {error && <p className="mt-1 text-red-700">Backend nedostupný: {error}</p>}
        {health && (
          <ul className="mt-1 text-slate-700">
            <li>Backend: {health.status}</li>
            <li>FHIR server: {health.fhir}</li>
            {health.nis_active && <li>Aktivní NIS konektor: {health.nis_active}</li>}
            {health.version && <li>Verze: {health.version}</li>}
          </ul>
        )}
      </section>

      <nav className="flex flex-wrap gap-3">
        <Link className="rounded-lg bg-slate-900 px-5 py-3 text-white" href="/dotaznik">
          Demo: dotazník ESS (tablet)
        </Link>
      </nav>
    </main>
  );
}
