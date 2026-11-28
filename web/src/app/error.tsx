"use client";

// Chyba při vykreslení stránky: místo prázdné obrazovky srozumitelná zpráva a možnost zkusit znovu.
import { useEffect } from "react";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <main className="mx-auto flex min-h-[60dvh] max-w-lg flex-col justify-center gap-4 px-6">
      <h1 className="text-[1.75rem] font-bold">Něco se nepovedlo</h1>
      <p className="text-muted">Stránku se nepodařilo zobrazit. Zkuste to znovu. Pokud chyba trvá, zkontrolujte spojení se serverem v Nastavení → Stav systému.{error.digest ? ` Kód chyby: ${error.digest}.` : ""}</p>
      <button type="button" onClick={reset} className="inline-flex min-h-11 w-fit items-center rounded-md bg-primary px-5 font-semibold text-white hover:brightness-110">Zkusit znovu</button>
    </main>
  );
}
