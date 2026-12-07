import type { ReactNode } from "react";
import type { LucideIcon } from "@/components/icons";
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
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[0.85rem] font-semibold ${tone ? TONE[tone] : ""} ${className}`}>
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
const ADH_LABEL: Record<string, string> = { good: "dobrá", risk: "riziko", poor: "nedostatečná", insufficient: "málo dat" };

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
    <section className={`rounded-[var(--radius-card)] border border-line bg-white p-5 shadow-[var(--shadow-card)] md:p-6 ${className}`}>
      {(title || actions) && (
        <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {title && <h2 className="text-[1.15rem] font-bold tracking-tight text-foreground">{title}</h2>}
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
        <h1 className="text-[2rem] font-extrabold tracking-[-0.025em] text-foreground">{title}</h1>
        {sub && <p className="mt-1 max-w-3xl text-muted">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function Kpi({ label, value, hint, tone = "default" }: { label: string; value: ReactNode; hint?: ReactNode; tone?: "default" | "alert" | "good" }) {
  const toneCls = tone === "alert" ? "text-bad" : tone === "good" ? "text-ok" : "text-foreground";
  return (
    <div className="rounded-[var(--radius-card)] border border-line bg-white p-5 shadow-[var(--shadow-card)]">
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
    <section aria-label={label} className="grid grid-cols-2 overflow-hidden rounded-[var(--radius-card)] border border-line bg-white shadow-[var(--shadow-card)] sm:grid-cols-[repeat(auto-fit,minmax(150px,1fr))]">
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
    primary: "bg-primary text-white hover:brightness-110 active:brightness-95",
    secondary: "bg-white text-primary ring-1 ring-inset ring-line hover:bg-primary-soft",
    ghost: "text-primary hover:bg-primary-soft",
    danger: "bg-white text-bad ring-1 ring-inset ring-red-200 hover:bg-bad-soft",
  }[variant];
  const s = size === "sm" ? "min-h-10 px-3 text-[0.9rem]" : "min-h-11 px-4 text-[0.95rem]";
  return (
    <button type={type} onClick={onClick} disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 rounded-xl font-bold transition disabled:cursor-not-allowed disabled:opacity-40 ${s} ${v} ${className}`}>
      {children}
    </button>
  );
}

/** Odkaz ve tvaru tlačítka (stejné varianty jako Button). */
export const linkButton = (variant: "primary" | "secondary" | "ghost" = "secondary") =>
  `inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-[0.95rem] font-bold transition ${
    variant === "primary" ? "bg-primary text-white hover:brightness-110" : variant === "secondary" ? "bg-white text-primary ring-1 ring-inset ring-line hover:bg-primary-soft" : "text-primary hover:bg-primary-soft"}`;

// Technické kódy chyb z API → věta pro člověka (stránka nikdy neukáže „patient_not_found“).
const ERROR_CS: Record<string, string> = {
  patient_not_found: "Pacient nebyl nalezen. Zkontrolujte odkaz nebo ho vyhledejte v seznamu pacientů.",
  patient_unknown: "Pacient nebyl nalezen.",
  report_not_found: "Zpráva nebyla nalezena.",
  import_not_found: "Import nebyl nalezen.",
  protocol_not_found: "Protokol nebyl nalezen.",
  unknown_token: "Odkaz už neplatí. Požádejte ambulanci o nový.",
  token_used: "Odkaz už byl použit. Požádejte ambulanci o nový.",
  token_expired: "Platnost odkazu vypršela. Požádejte ambulanci o nový.",
  unknown_thread: "Konverzace nebyla nalezena.",
  thread_closed: "Konverzace je uzavřená.",
  unknown_tablet: "Tablet nebyl nalezen.",
  tablet_offline: "Tablet teď neodpovídá. Zkontrolujte, že je zapnutý a připojený.",
  report_final: "Zpráva je už finalizovaná a nejde upravit.",
  invalid_rc: "Rodné číslo nemá platný tvar.",
  invalid_phone: "Telefonní číslo nemá platný tvar.",
  unauthorized: "Přihlášení vypršelo. Přihlaste se prosím znovu.",
  forbidden: "Tuto akci tento účet provést nesmí.",
  backend_unreachable: "Server spánkového centra teď neodpovídá. Zkuste to prosím za chvíli.",
};
export const errorText = (error: string) =>
  ERROR_CS[error] ?? (/^[a-z][a-z0-9_]*$/.test(error) ? `Akce se nepodařila (${error.replace(/_/g, " ")}). Zkuste to prosím znovu.` : error);

export function ErrorBox({ error }: { error: string | null }) {
  if (!error) return null;
  return <p role="alert" className="rounded-xl border border-red-200 bg-bad-soft px-4 py-3 font-medium text-red-800">{errorText(error)}</p>;
}

export function Loading({ what = "Načítám…" }: { what?: string }) {
  return <p className="text-muted" aria-live="polite">{what}</p>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center font-medium text-muted">{children}</p>;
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
    <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center ${box} ${solid ? "bg-primary text-white" : "bg-primary-soft text-primary"}`}>
      <Icon className={size === "sm" ? "size-4" : "size-5"} strokeWidth={2.2} />
    </span>
  );
}

/** Pás „čárek“ (mini graf v KPI kartě): 40 svislých čárek, barevné podle podílu segmentů, zbytek šedý. */
const TICK_BG: Record<Tone, string> = { ok: "var(--ok)", warn: "var(--warn)", bad: "var(--bad)", info: "var(--primary)", neutral: "var(--sev-2)" };
export function TickBar({ parts, total, left, right, label }: {
  parts: { n: number; tone: Tone }[]; total: number; left?: ReactNode; right?: ReactNode; label: string;
}) {
  const N = 40;
  const colors: string[] = [];
  for (const p of parts) {
    const k = total > 0 ? Math.round((p.n / total) * N) : 0;
    for (let i = 0; i < k && colors.length < N; i++) colors.push(TICK_BG[p.tone]);
  }
  while (colors.length < N) colors.push("var(--sev-off)");
  return (
    <div className="mt-4">
      {(left || right) && (
        <div className="mb-1.5 flex items-baseline justify-between gap-2 text-[0.78rem] text-muted">
          <span>{left}</span><span>{right}</span>
        </div>
      )}
      <div role="img" aria-label={label} className="flex h-9 items-stretch gap-[3px]">
        {colors.map((c, i) => <span key={i} className="flex-1 rounded-full" style={{ background: c }} />)}
      </div>
    </div>
  );
}

/** KPI karta: svislý akcent u popisu, velké tučné číslo, ikona v dlaždici vpravo, štítek změny vpravo dole.
 *  featured = zvýrazněná karta (jedna na řádek, nejdůležitější číslo): tmavě modrá, s tone="bad" červená (urgentní). */
export function KpiCard({ label, value, delta, hint, tone, icon: Icon, featured = false, children }: {
  label: string; value: ReactNode; delta?: { text: string; tone: Tone }; hint?: ReactNode; icon?: LucideIcon; tone?: Tone; featured?: boolean; children?: ReactNode;
}) {
  const toneCls: Partial<Record<Tone, string>> = { ok: "text-ok", warn: "text-warn", bad: "text-bad" };
  const alarm = featured && tone === "bad";
  const valueCls = featured ? "text-[#fff]" : tone ? toneCls[tone] ?? "text-foreground" : "text-foreground";
  return (
    <div className={`relative flex flex-col overflow-hidden rounded-[var(--radius-card)] px-5 py-4 ${featured
      ? alarm
        ? "bg-[linear-gradient(135deg,#7a1610_0%,#a51f16_55%,#c8321f_100%)] text-[#fff] shadow-[0_14px_30px_-12px_rgba(143,28,19,0.65)]"
        : "bg-[linear-gradient(135deg,#0e1f4d_0%,#1a3a8f_55%,#1e4bb8_100%)] text-[#fff] shadow-[0_14px_30px_-12px_rgba(14,31,77,0.7)]"
      : "border border-line bg-white shadow-[var(--shadow-card)]"}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 border-l-[3px] pl-3" style={{ borderColor: featured ? "rgba(255,255,255,0.35)" : "var(--primary)" }}>
          <p className={`text-[0.9rem] font-semibold ${featured ? "text-[rgba(255,255,255,0.80)]" : "text-muted"}`}>{label}</p>
          <p className={`mt-0.5 whitespace-nowrap text-[2.2rem] font-extrabold leading-tight tracking-tight tabular-nums ${valueCls}`}>{value}</p>
        </div>
        {Icon && (
          <span aria-hidden="true" className={`grid size-11 shrink-0 place-items-center rounded-xl ${featured ? `${alarm ? "bg-[rgba(255,255,255,0.16)]" : "bg-[#1e4bb8]"} text-[#fff] ring-1 ring-[rgba(255,255,255,0.25)]` : "bg-primary-soft text-primary"}`}>
            <Icon className="size-6" />
          </span>
        )}
      </div>
      {children}
      {(hint || delta) && (
        <div className="mt-auto flex items-end justify-between gap-3 pt-3">
          {hint ? <p className={`pl-[15px] text-[0.85rem] font-medium ${featured ? "text-[rgba(255,255,255,0.70)]" : "text-muted"}`}>{hint}</p> : <span />}
          {delta && (featured
            ? <span className="inline-flex shrink-0 items-center rounded-full px-3 py-1 text-[0.85rem] font-bold text-[#fff] ring-1 ring-inset ring-[rgba(255,255,255,0.35)]">{delta.text}</span>
            : <Pill tone={delta.tone} className="shrink-0 px-3 py-1">{delta.text}</Pill>)}
        </div>
      )}
    </div>
  );
}
