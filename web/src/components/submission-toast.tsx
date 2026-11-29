"use client";

// Toast „Pacient odeslal dotazník“ kdekoli v aplikaci personálu (AppShell). Každých 5 s se podívá na poslední
// odeslané dotazníky (GET /kiosk/submissions); první načtení jen nastaví výchozí stav, toast je jen pro nové.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ClipboardCheck, X } from "lucide-react";
import { api } from "@/lib/api";
import { nameOr, usePatientNames } from "@/lib/patient-names";

type Sub = { id: number; patient_id: string; patient_display: string; ess_total: number | null; label: string; title?: string | null; device: string | null };

const SHOW_MS = 12_000;

export function SubmissionToasts() {
  const names = usePatientNames();
  const [toasts, setToasts] = useState<Sub[]>([]);
  const last = useRef<number | null>(null); // nejvyšší už viděné id; null = ještě nenačteno

  useEffect(() => {
    const tick = () => api<Sub[]>("/kiosk/submissions?limit=5").then((rows) => {
      const top = rows.reduce((m, r) => Math.max(m, r.id), 0);
      if (last.current !== null) {
        const fresh = rows.filter((r) => r.id > last.current!).sort((a, b) => a.id - b.id);
        if (fresh.length) setToasts((t) => [...t, ...fresh].slice(-3));
      }
      last.current = Math.max(last.current ?? 0, top);
    }).catch(() => undefined);
    tick();
    const t = setInterval(tick, 5000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!toasts.length) return;
    const t = setTimeout(() => setToasts((x) => x.slice(1)), SHOW_MS);
    return () => clearTimeout(t);
  }, [toasts]);

  const close = (id: number) => setToasts((t) => t.filter((x) => x.id !== id));
  return (
    <div aria-live="polite" className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2">
      {toasts.map((s) => (
        <div key={s.id} role="status" data-testid="submission-toast"
          className="pointer-events-auto flex items-start gap-3 rounded-lg border border-line border-l-4 border-l-primary bg-white p-3 shadow-lg">
          <ClipboardCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Pacient odeslal dotazník</p>
            <p className="text-[0.92rem]">
              <Link href={`/pacienti/${s.patient_id}`} onClick={() => close(s.id)} className="font-semibold text-primary underline underline-offset-2">
                {nameOr(names, s.patient_id, s.patient_display)}
              </Link>
              {" · "}{s.ess_total !== null ? `ESS ${s.ess_total} (${s.label})` : (s.title ?? s.label)}
              {s.device ? ` · ${s.device}` : ""}
            </p>
          </div>
          <button type="button" onClick={() => close(s.id)} aria-label="Zavřít oznámení"
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted hover:bg-surface"><X className="size-4" /></button>
        </div>
      ))}
    </div>
  );
}
