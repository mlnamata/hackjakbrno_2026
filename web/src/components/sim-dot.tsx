/** Červená tečka vpravo dole: tato část běží v simulaci (bez skutečného napojení nebo bez backendu).
 *  Na webu se slovo „simulace“ nepíše (rozhodnutí majitele); popis je jen pro čtečky obrazovky. */
export function SimDot({ show = true }: { show?: boolean }) {
  if (!show) return null;
  return (
    <span role="img" aria-label="Simulovaná část systému" data-testid="sim-dot"
      className="pointer-events-none fixed bottom-3 right-3 z-[60] size-2.5 rounded-full bg-red-600 ring-2 ring-white" />
  );
}
