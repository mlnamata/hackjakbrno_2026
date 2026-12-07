/** Značka ClinicFlow (7. 12., varianta D): srpek měsíce přeťatý vlnou dechu. Stejná kresba je v public/icon.svg.
 *  Výřezy (vnitřek srpku, vlna) kreslí barva podkladu, takže nepotřebuje masku ani jedinečná id.
 *  Barvy přes tokeny `--logo-bg` a `--logo-fg` (tmavý režim, tmavé menu: public/brand/icon-dark.svg). */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" fill="none" aria-hidden="true">
      <rect width="512" height="512" rx="112" fill="var(--logo-bg)" />
      <circle cx="246" cy="256" r="150" fill="var(--logo-fg)" />
      <circle cx="318" cy="200" r="128" fill="var(--logo-bg)" />
      <path d="M40 330 C120 290 200 290 256 330 S392 370 472 330" stroke="var(--logo-bg)" strokeWidth="44" strokeLinecap="round" />
    </svg>
  );
}

/** Značka s názvem, pro stránky mimo menu (přihlášení, porota, pacient). */
export function Brand({ sub }: { sub?: string }) {
  return (
    <span className="inline-flex items-center gap-3">
      <Logo size={36} />
      <span className="flex flex-col leading-tight">
        <span className="text-[1.15rem] font-bold text-foreground">ClinicFlow</span>
        {sub && <span className="text-[0.85rem] text-muted">{sub}</span>}
      </span>
    </span>
  );
}
