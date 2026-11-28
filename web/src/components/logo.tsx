/** Značka ClinicFlow (brand assets 28. 11.): křivka dechu / signálu se třemi hvězdami noci. Stejná kresba je
 *  v public/icon.svg. Barvy přes tokeny `--logo-bg` a `--logo-fg`, takže v tmavém režimu platí tmavá varianta
 *  (public/brand/icon-dark.svg). */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" fill="none" aria-hidden="true">
      <rect width="512" height="512" rx="104" fill="var(--logo-bg)" />
      <path d="M68 286 L116 286 L144 220 L172 286 L216 140 L260 378 L298 286 L444 286" stroke="var(--logo-fg)" strokeWidth="26" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M344 153 Q349 173 369 178 Q349 183 344 203 Q339 183 319 178 Q339 173 344 153 Z" fill="var(--logo-fg)" />
      <path d="M388 131 Q391.5 144.5 405 148 Q391.5 151.5 388 165 Q384.5 151.5 371 148 Q384.5 144.5 388 131 Z" fill="var(--logo-fg)" />
      <path d="M388 192 Q391 203 402 206 Q391 209 388 220 Q385 209 374 206 Q385 203 388 192 Z" fill="var(--logo-fg)" />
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
