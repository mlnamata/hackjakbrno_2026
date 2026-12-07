"use client";

// Společný vzhled toastů v aplikaci personálu: jeden sloupec vpravo dole (AppShell), karta s ikonou, titulkem a zavíráním.
import type { ReactNode } from "react";
import { X, type LucideIcon } from "@/components/icons";

export type ToastTone = "primary" | "ok" | "info" | "warn";
const BORDER: Record<ToastTone, string> = { primary: "border-l-primary", ok: "border-l-ok", info: "border-l-info", warn: "border-l-warn" };
const ICON: Record<ToastTone, string> = { primary: "text-primary", ok: "text-ok", info: "text-info", warn: "text-warn" };

export const TOAST_MS = 12_000;

export function ToastStack({ children }: { children: ReactNode }) {
  return (
    <div aria-live="polite" className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2">
      {children}
    </div>
  );
}

export function ToastCard({ icon: Icon, title, tone = "primary", onClose, testId, children }:
  { icon: LucideIcon; title: string; tone?: ToastTone; onClose: () => void; testId: string; children: ReactNode }) {
  return (
    <div role="status" data-testid={testId}
      className={`pointer-events-auto flex items-start gap-3 rounded-lg border border-line border-l-4 ${BORDER[tone]} bg-white p-3 shadow-lg`}>
      <Icon aria-hidden="true" className={`mt-0.5 size-5 shrink-0 ${ICON[tone]}`} />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{title}</p>
        {children}
      </div>
      <button type="button" onClick={onClose} aria-label="Zavřít oznámení"
        className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted hover:bg-surface"><X className="size-4" /></button>
    </div>
  );
}
