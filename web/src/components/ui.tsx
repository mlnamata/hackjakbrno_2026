import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import type { AdherenceCategory, Severity } from "@/lib/types";

// Základní stavebnice rozhraní (docs/24_DESIGN.md). Tři oddělené významové systémy, barvu vždy určuje kód z dat:
//   stav (adherence, závažnost varování) = semafor ok/warn/bad,
//   tíže OSA = ukazatel se třemi dílky v barvě inkoustu (fakt o nemoci, ne poplach),
//   AI = fialová s přerušovaným okrajem (návrh, zatím nepotvrzený).

export type Tone = "ok" | "warn" | "bad" | "info" | "neutral";
const TONE: Record<Tone, string> = {
  ok: "bg-ok-soft text-ok",
  warn: "bg-warn-soft text-warn",
  bad: "bg-bad-soft text-bad",
  info: "bg-info-soft text-info",
  neutral: "bg-slate-100 text-slate-700",
};
const DOT: Record<Tone, string> = { ok: "bg-ok", warn: "bg-warn", bad: "bg-bad", info: "bg-info", neutral: "bg-slate-500" };

export function Pill({ children, className = "", tone }: { children: ReactNode; className?: string; tone?: Tone }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[0.85rem] font-medium ${tone ? TONE[tone] : ""} ${className}`}>
      {children}
    </span>
  );
}

/** Stavová tečka + text (semafor). */
export function StatusDot({ tone, children }: { tone: Tone; children?: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden="true" className={`inline-block size-2.5 shrink-0 rounded-full ${DOT[tone]}`} />
      {children}
    </span>
  );
}

const SEV: Record<string, { label: string; level: 0 | 1 | 2 | 3 }> = {
  none: { label: "bez OSA", level: 0 },
  mild: { label: "lehká OSA", level: 1 },
  moderate: { label: "střední OSA", level: 2 },
  severe: { label: "těžká OSA", level: 3 },
};

/** Tíže OSA: ▮▯▯ / ▮▮▯ / ▮▮▮. Čte se tvarem i textem, nesplete se se semaforem adherence. */
export function SeverityBadge({ s, compact = false }: { s: Severity; compact?: boolean }) {
  if (!s) return null;
  const v = SEV[s];
  const shade = ["var(--sev-1)", "var(--sev-2)", "var(--sev-3)"][Math.max(0, v.level - 1)];
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap text-[0.9rem] font-medium text-foreground" title={v.label}>
      <span aria-hidden="true" className="inline-flex items-end gap-[3px]">
        {[1, 2, 3].map((i) => (
          <span key={i} className="w-[5px] rounded-[1.5px]" style={{ height: 6 + i * 3, background: i <= v.level ? shade : "var(--sev-off)" }} />
        ))}
      </span>
      <span className={compact ? "sr-only" : ""}>{v.label}</span>
    </span>
  );
}

export const adherenceTone = (c: AdherenceCategory): Tone => (c === "good" ? "ok" : c === "risk" ? "warn" : c === "poor" ? "bad" : "neutral");
const ADH_LABEL: Record<string, string> = { good: "dobrá", risk: "riziko", poor: "nedostatečná" };

/** Adherence k PAP: semafor + procento nocí ≥ 4 h za 30 dní. */
export function AdherenceBadge({ c, pct, label = true }: { c: AdherenceCategory; pct?: number | null; label?: boolean }) {
  if (!c) return <span className="text-[0.9rem] text-muted">bez PAP</span>;
  return (
    <Pill tone={adherenceTone(c)}>
      <span aria-hidden="true" className={`inline-block size-2 rounded-full ${DOT[adherenceTone(c)]}`} />
      {label && <span>{pct === undefined ? `adherence ${ADH_LABEL[c]}` : ADH_LABEL[c]}</span>}
      {pct !== undefined && pct !== null && <span className="tabular-nums">{pct.toLocaleString("cs-CZ", { maximumFractionDigits: 0 })} %</span>}
      <span className="sr-only">{`adherence ${ADH_LABEL[c]}`}</span>
    </Pill>
  );
}

export function AiBadge() {
  return <Pill className="border border-dashed border-ai bg-ai-soft text-ai">návrh AI</Pill>;
}

export const alertTone = (sev: string): Tone => (sev === "high" ? "bad" : sev === "medium" ? "warn" : "info");
const ALERT: Record<string, string> = {
  high: "border-l-bad bg-bad-soft",
  medium: "border-l-warn bg-warn-soft",
  low: "border-l-info bg-info-soft",
};
export function alertClass(sev: string) {
  return ALERT[sev] ?? ALERT.low;
}

export function Card({ title, children, actions, className = "", description }: { title?: ReactNode; children: ReactNode; actions?: ReactNode; className?: string; description?: ReactNode }) {
  return (
    <section className={`rounded-[var(--radius-card)] border border-line/70 bg-white p-5 shadow-[var(--shadow-card)] md:p-6 ${className}`}>
      {(title || actions) && (
        <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {title && <h2 className="text-[1.15rem] font-semibold text-foreground">{title}</h2>}
            {description && <p className="mt-0.5 text-[0.92rem] text-muted">{description}</p>}
          </div>
          {actions}
        </header>
      )}
      {children}
    </section>
  );
}

/** Nadpis stránky: název, jedna věta kontextu, akce vpravo. */
export function PageHeader({ title, sub, actions, back, crumb }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode; back?: ReactNode; crumb?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        {back}
        {crumb && <p className="mb-1 text-[0.85rem] text-muted">{crumb}</p>}
        <h1 className="text-[1.85rem] font-bold text-foreground">{title}</h1>
        {sub && <p className="mt-1 max-w-3xl text-muted">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function Kpi({ label, value, hint, tone = "default" }: { label: string; value: ReactNode; hint?: ReactNode; tone?: "default" | "alert" | "good" }) {
  const toneCls = tone === "alert" ? "text-bad" : tone === "good" ? "text-ok" : "text-foreground";
  return (
    <div className="rounded-[var(--radius-card)] border border-line/70 bg-white p-4 shadow-[var(--shadow-card)]">
      <p className="text-[0.92rem] text-muted">{label}</p>
      <p className={`mt-1 text-3xl font-bold tabular-nums ${toneCls}`}>{value}</p>
      {hint && <p className="mt-1 text-[0.88rem] text-muted">{hint}</p>}
    </div>
  );
}

/** Pás čísel: jeden řádek hodnot oddělených linkou místo mřížky karet. */
export function StatStrip({ items, label }: { label: string; items: { label: string; value: ReactNode; hint?: ReactNode; tone?: Tone }[] }) {
  const toneCls: Partial<Record<Tone, string>> = { ok: "text-ok", warn: "text-warn", bad: "text-bad" };
  return (
    <section aria-label={label} className="grid grid-cols-2 overflow-hidden rounded-[var(--radius-card)] border border-line/70 bg-white shadow-[var(--shadow-card)] sm:grid-cols-[repeat(auto-fit,minmax(150px,1fr))]">
      {items.map((it) => (
        <div key={it.label} className="border-b border-r border-line px-5 py-4 [margin:0_-1px_-1px_0]">
          <p className="text-[0.9rem] text-muted">{it.label}</p>
          <p className={`mt-0.5 text-[2rem] font-bold leading-tight tabular-nums ${it.tone ? toneCls[it.tone] ?? "" : "text-foreground"}`}>{it.value}</p>
          {it.hint && <p className="text-[0.85rem] text-muted">{it.hint}</p>}
        </div>
      ))}
    </section>
  );
}

export function Button({ children, onClick, variant = "primary", disabled, type = "button", className = "", size = "md" }: {
  children: ReactNode; onClick?: () => void; variant?: "primary" | "secondary" | "ghost" | "danger"; disabled?: boolean; type?: "button" | "submit"; className?: string; size?: "md" | "sm";
}) {
  const v = {
    primary: "bg-primary text-white shadow-[var(--shadow-brand)] hover:brightness-110 active:brightness-95",
    secondary: "bg-white text-primary ring-1 ring-inset ring-line hover:bg-primary-soft",
    ghost: "text-primary hover:bg-primary-soft",
    danger: "bg-white text-bad ring-1 ring-inset ring-red-200 hover:bg-bad-soft",
  }[variant];
  const s = size === "sm" ? "min-h-10 px-3 text-[0.9rem]" : "min-h-11 px-4 text-[0.95rem]";
  return (
    <button type={type} onClick={onClick} disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${s} ${v} ${className}`}>
      {children}
    </button>
  );
}

/** Odkaz ve tvaru tlačítka (stejné varianty jako Button). */
export const linkButton = (variant: "primary" | "secondary" | "ghost" = "secondary") =>
  `inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-[0.95rem] font-semibold transition ${
    variant === "primary" ? "bg-primary text-white shadow-[var(--shadow-brand)] hover:brightness-110" : variant === "secondary" ? "bg-white text-primary ring-1 ring-inset ring-line hover:bg-primary-soft" : "text-primary hover:bg-primary-soft"}`;

export function ErrorBox({ error }: { error: string | null }) {
  if (!error) return null;
  return <p role="alert" className="rounded-lg border-l-4 border-l-bad bg-bad-soft px-4 py-3 text-red-800">{error}</p>;
}

export function Loading({ what = "Načítám…" }: { what?: string }) {
  return <p className="text-muted" aria-live="polite">{what}</p>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-dashed border-line px-4 py-6 text-center text-muted">{children}</p>;
}

/** Noční pás (docs/24 §3.4): jedno políčko = jedna noc. Plné ≥ 4 h, světlé < 4 h, prázdné = nepoužito. */
export function NightStrip({ nights, size = "md" }: { nights: { date: string; usage_h: number | null }[]; size?: "sm" | "md" }) {
  if (!nights.length) return null;
  const ge4 = nights.filter((n) => (n.usage_h ?? 0) >= 4).length;
  const cell = size === "sm" ? "h-3.5 w-[7px]" : "h-6 w-[11px]";
  return (
    <figure className="inline-flex flex-col gap-1.5">
      <div className="flex items-end gap-[3px]" role="img" aria-label={`Užívání přístroje: ${ge4} z ${nights.length} nocí alespoň 4 hodiny`}>
        {nights.map((n) => {
          const h = n.usage_h ?? 0;
          const bg = h >= 4 ? "var(--night-full)" : h > 0 ? "var(--night-short)" : "var(--night-none)";
          return <span key={n.date} title={`${n.date}: ${h ? `${h.toLocaleString("cs-CZ", { maximumFractionDigits: 1 })} h` : "nepoužito"}`} className={`${cell} rounded-[2px]`} style={{ background: bg }} />;
        })}
      </div>
      {size === "md" && (
        <figcaption className="text-[0.85rem] text-muted">
          {ge4} z {nights.length} nocí alespoň 4 hodiny. Světlé políčko je kratší noc, prázdné noc bez přístroje.
        </figcaption>
      )}
    </figure>
  );
}

/** Ikona v modré dlaždici (styl docs/24 §6). solid = přechod značky s bílou ikonou, jinak jemný podklad. */
export function IconTile({ icon: Icon, solid = true, size = "md" }: { icon: LucideIcon; solid?: boolean; size?: "sm" | "md" }) {
  const box = size === "sm" ? "size-8 rounded-lg" : "size-11 rounded-xl";
  return (
    <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center ${box} ${solid ? "text-white shadow-[var(--shadow-brand)]" : "bg-primary-soft text-primary"}`}
      style={solid ? { background: "var(--grad-brand)" } : undefined}>
      <Icon className={size === "sm" ? "size-4" : "size-5"} strokeWidth={2.2} />
    </span>
  );
}

/** KPI karta: popis, velké číslo, změna a ikona v dlaždici vpravo. */
export function KpiCard({ label, value, delta, hint, icon, tone }: {
  label: string; value: ReactNode; delta?: { text: string; tone: Tone }; hint?: ReactNode; icon: LucideIcon; tone?: Tone;
}) {
  const toneCls: Partial<Record<Tone, string>> = { ok: "text-ok", warn: "text-warn", bad: "text-bad" };
  return (
    <div className="flex items-start justify-between gap-3 rounded-[var(--radius-card)] border border-line/70 bg-white p-5 shadow-[var(--shadow-card)]">
      <div className="min-w-0">
        <p className="text-[0.9rem] text-muted">{label}</p>
        <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
          <span className={`whitespace-nowrap text-[1.75rem] font-bold leading-tight tabular-nums ${tone ? toneCls[tone] ?? "text-foreground" : "text-foreground"}`}>{value}</span>
          {delta && <span className={`text-[0.88rem] font-semibold ${toneCls[delta.tone] ?? "text-muted"}`}>{delta.text}</span>}
        </p>
        {hint && <p className="mt-0.5 text-[0.85rem] text-muted">{hint}</p>}
      </div>
      <IconTile icon={icon} />
    </div>
  );
}

/** Půlkruhový ukazatel 0–100 % s přechodem značky. */
export function Gauge({ pct, label, sub }: { pct: number; label: string; sub?: ReactNode }) {
  const r = 70, c = Math.PI * r, v = Math.max(0, Math.min(100, pct));
  return (
    <figure className="flex flex-col items-center" role="img" aria-label={`${label}: ${Math.round(v)} %`}>
      <svg viewBox="0 0 180 100" className="w-full max-w-[16rem]">
        <defs>
          <linearGradient id="gauge-grad" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0%" stopColor="#1b36c7" /><stop offset="100%" stopColor="#5b8cff" />
          </linearGradient>
        </defs>
        <path d="M20 90 A70 70 0 0 1 160 90" fill="none" stroke="var(--night-none)" strokeWidth="14" strokeLinecap="round" />
        <path d="M20 90 A70 70 0 0 1 160 90" fill="none" stroke="url(#gauge-grad)" strokeWidth="14" strokeLinecap="round"
          strokeDasharray={`${(v / 100) * c} ${c}`} />
        <text x="90" y="80" textAnchor="middle" fontSize="30" fontWeight="700" fill="var(--foreground)">{Math.round(v)} %</text>
      </svg>
      <figcaption className="-mt-1 text-center text-[0.88rem] text-muted">{sub}</figcaption>
    </figure>
  );
}

/** Prstenec: část z celku (např. pacienti na PAP z celku). */
export function Ring({ value, total, label }: { value: number; total: number; label: ReactNode }) {
  const r = 52, c = 2 * Math.PI * r, f = total ? value / total : 0;
  return (
    <figure className="relative inline-flex size-36 items-center justify-center" role="img" aria-label={`${value} z ${total}`}>
      <svg viewBox="0 0 128 128" className="absolute inset-0 -rotate-90">
        <defs>
          <linearGradient id="ring-grad" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0%" stopColor="#5b8cff" /><stop offset="100%" stopColor="#1b36c7" />
          </linearGradient>
        </defs>
        <circle cx="64" cy="64" r={r} fill="none" stroke="var(--night-none)" strokeWidth="12" />
        <circle cx="64" cy="64" r={r} fill="none" stroke="url(#ring-grad)" strokeWidth="12" strokeLinecap="round" strokeDasharray={`${f * c} ${c}`} />
      </svg>
      <figcaption className="relative text-center leading-tight">
        <span className="block text-[1.75rem] font-bold tabular-nums">{value}</span>
        <span className="text-[0.8rem] text-muted">{label}</span>
      </figcaption>
    </figure>
  );
}
