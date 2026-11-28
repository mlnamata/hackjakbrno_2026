/** Značka: srpek měsíce nad vlnou dechu (spánek + dýchání), v noční modři. Stejná kresba je v public/icon.svg. */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="var(--primary)" />
      <path d="M19.5 7.5a7 7 0 1 0 5 11.2A8.2 8.2 0 0 1 19.5 7.5Z" fill="var(--background)" />
      <path d="M6 24.5c2.2-2.4 4.4-2.4 6.6 0s4.4 2.4 6.6 0 4.4-2.4 6.6 0" fill="none" stroke="var(--background)" strokeWidth="1.8" strokeLinecap="round" opacity=".75" />
    </svg>
  );
}

/** Značka s názvem, pro stránky mimo menu (přihlášení, porota, pacient). */
export function Brand({ sub }: { sub?: string }) {
  return (
    <span className="inline-flex items-center gap-3">
      <Logo size={36} />
      <span className="flex flex-col leading-tight">
        <span className="text-[1.15rem] font-bold text-foreground">SomnoFlow</span>
        {sub && <span className="text-[0.85rem] text-muted">{sub}</span>}
      </span>
    </span>
  );
}
