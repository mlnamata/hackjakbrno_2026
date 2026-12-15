/** Značka MediFlow (logo 15. 12. 2026): „MF“ (M v barvě inkoustu, F petrolejové) se zelenou linkou pod ní.
 *  V aplikaci bez podkladové dlaždice; dlaždice (tile) jen tam, kde je potřeba plocha, jako v ikoně aplikace.
 *  Stejná kresba je v public/icon.svg, původní předloha v public/brand/mediflow-logo-original.webp.
 *  Barvy přes tokeny `--logo-bg`, `--logo-ink`, `--logo-teal` a `--logo-bar` (globals.css), takže v tmavém režimu
 *  platí tmavá varianta (public/brand/icon-dark.svg). */
export function Logo({ size = 28, tile = false }: { size?: number; tile?: boolean }) {
  // bez dlaždice (výchozí, v aplikaci): jen písmena MF a linka, výřez těsně kolem kresby; size = výška
  if (!tile) return (
    <svg width={Math.round((size * 349) / 296)} height={size} viewBox="82 108 349 296" aria-hidden="true" className="shrink-0">
      <polygon points="82,337 82,108 146,108 210,252 274,108 332,108 230,337 190,337 138,220 138,337" fill="var(--logo-ink)" />
      <path d="M276 108H431V156H326V203H417V243H326V337H276Z" fill="var(--logo-teal)" />
      <rect x="82" y="370" width="349" height="34" fill="var(--logo-bar)" />
    </svg>
  );
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" aria-hidden="true" className="shrink-0">
      <rect width="512" height="512" rx="104" fill="var(--logo-bg)" />
      <polygon points="82,337 82,108 146,108 210,252 274,108 332,108 230,337 190,337 138,220 138,337" fill="var(--logo-ink)" />
      <path d="M276 108H431V156H326V203H417V243H326V337H276Z" fill="var(--logo-teal)" />
      <rect x="82" y="370" width="349" height="34" fill="var(--logo-bar)" />
    </svg>
  );
}

/** Slovní značka: „Medi“ v barvě textu, „Flow“ petrolejově jako v logu. */
export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`font-bold tracking-tight text-foreground ${className}`}>
      Medi<span className="text-[var(--logo-teal)]">Flow</span>
    </span>
  );
}

/** Značka s názvem, pro stránky mimo menu (přihlášení, porota, pacient). */
export function Brand({ sub }: { sub?: string }) {
  return (
    <span className="inline-flex items-center gap-3">
      <Logo size={30} />
      <span className="flex flex-col leading-tight">
        <Wordmark className="text-[1.15rem]" />
        {sub && <span className="text-[0.85rem] text-muted">{sub}</span>}
      </span>
    </span>
  );
}
