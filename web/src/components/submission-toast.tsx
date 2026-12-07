"use client";

// Toast „Pacient odeslal dotazník“ kdekoli v aplikaci personálu (AppShell). Každých 5 s se podívá na poslední
// odeslané dotazníky (GET /kiosk/submissions); první načtení jen nastaví výchozí stav, toast je jen pro nové.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ClipboardCheck } from "@/components/icons";
import { api } from "@/lib/api";
import { nameOr, usePatientNames } from "@/lib/patient-names";
import { TOAST_MS, ToastCard } from "@/components/toast";

type Sub = { id: number; patient_id: string; patient_display: string; ess_total: number | null; label: string; title?: string | null; device: string | null };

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
    const t = setTimeout(() => setToasts((x) => x.slice(1)), TOAST_MS);
    return () => clearTimeout(t);
  }, [toasts]);

  const close = (id: number) => setToasts((t) => t.filter((x) => x.id !== id));
  return toasts.map((s) => (
    <ToastCard key={s.id} icon={ClipboardCheck} title="Pacient odeslal dotazník" onClose={() => close(s.id)} testId="submission-toast">
      <p className="text-[0.92rem]">
        <Link href={`/pacienti/${s.patient_id}`} onClick={() => close(s.id)} className="font-semibold text-primary underline underline-offset-2">
          {nameOr(names, s.patient_id, s.patient_display)}
        </Link>
        {" · "}{s.ess_total !== null ? `ESS ${s.ess_total} (${s.label})` : (s.title ?? s.label)}
        {s.device ? ` · ${s.device}` : ""}
      </p>
    </ToastCard>
  ));
}
