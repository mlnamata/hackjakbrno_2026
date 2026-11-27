import type { ReactNode } from "react";
import type { AdherenceCategory, Severity } from "@/lib/types";

// Tři oddělené barevné systémy (docs/04 §6.1): tíže OSA, adherence, AI. Barvu vždy určuje kód z dat.
const SEV: Record<string, { label: string; cls: string }> = {
  none: { label: "bez OSA", cls: "bg-slate-100 text-slate-700" },
  mild: { label: "lehká OSA", cls: "bg-sky-50 text-sky-800 ring-1 ring-sky-200" },
  moderate: { label: "střední OSA", cls: "bg-amber-50 text-amber-800 ring-1 ring-amber-200" },
  severe: { label: "těžká OSA", cls: "bg-red-50 text-red-800 ring-1 ring-red-200" },
};
const ADH: Record<string, { label: string; cls: string }> = {
  good: { label: "adherence dobrá", cls: "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200" },
  risk: { label: "adherence riziko", cls: "bg-amber-50 text-amber-800 ring-1 ring-amber-200" },
  poor: { label: "adherence nedostatečná", cls: "bg-red-50 text-red-800 ring-1 ring-red-200" },
};
const ALERT: Record<string, string> = {
  high: "border-l-red-600 bg-red-50/60",
  medium: "border-l-amber-500 bg-amber-50/60",
  low: "border-l-sky-500 bg-sky-50/60",
};

export function Pill({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-sm font-medium ${className}`}>{children}</span>;
}

export function SeverityBadge({ s }: { s: Severity }) {
  if (!s) return null;
  const v = SEV[s];
  return <Pill className={v.cls}>{v.label}</Pill>;
}

export function AdherenceBadge({ c, pct }: { c: AdherenceCategory; pct?: number | null }) {
  if (!c) return <Pill className="bg-slate-100 text-slate-600">bez PAP</Pill>;
  const v = ADH[c];
  return (
    <Pill className={v.cls}>
      {v.label}
      {pct !== undefined && pct !== null ? ` · ${pct.toLocaleString("cs-CZ")} %` : ""}
    </Pill>
  );
}

export function AiBadge() {
  return <Pill className="bg-ai-soft text-ai ring-1 ring-violet-200">návrh AI</Pill>;
}

export function alertClass(sev: string) {
  return ALERT[sev] ?? ALERT.low;
}

export function Card({ title, children, actions, className = "" }: { title?: ReactNode; children: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-line bg-white p-5 shadow-[0_1px_2px_rgba(15,27,45,0.04)] ${className}`}>
      {(title || actions) && (
        <header className="mb-3 flex items-center justify-between gap-3">
          {title && <h2 className="text-lg font-semibold text-foreground">{title}</h2>}
          {actions}
        </header>
      )}
      {children}
    </section>
  );
}

export function Kpi({ label, value, hint, tone = "default" }: { label: string; value: ReactNode; hint?: ReactNode; tone?: "default" | "alert" | "good" }) {
  const toneCls = tone === "alert" ? "text-red-700" : tone === "good" ? "text-emerald-700" : "text-primary";
  return (
    <div className="rounded-2xl border border-line bg-white p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className={`mt-1 text-3xl font-semibold tabular-nums ${toneCls}`}>{value}</p>
      {hint && <p className="mt-1 text-sm text-muted">{hint}</p>}
    </div>
  );
}

export function Button({ children, onClick, variant = "primary", disabled, type = "button", className = "" }: {
  children: ReactNode; onClick?: () => void; variant?: "primary" | "secondary" | "ghost"; disabled?: boolean; type?: "button" | "submit"; className?: string;
}) {
  const v = {
    primary: "bg-primary text-white hover:bg-[#16304f]",
    secondary: "bg-white text-primary ring-1 ring-primary/30 hover:bg-primary-soft",
    ghost: "text-primary hover:bg-primary-soft",
  }[variant];
  return (
    <button type={type} onClick={onClick} disabled={disabled}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 font-medium transition disabled:opacity-40 ${v} ${className}`}>
      {children}
    </button>
  );
}

export function ErrorBox({ error }: { error: string | null }) {
  if (!error) return null;
  return <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-red-800">{error}</p>;
}

export function Loading({ what = "Načítám…" }: { what?: string }) {
  return <p className="animate-pulse text-muted" aria-live="polite">{what}</p>;
}
