"use client";

// Chyba v kořenovém layoutu: vlastní <html>, bez závislosti na stylech aplikace.
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="cs">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: 32, maxWidth: 520, margin: "10vh auto" }}>
        <h1>ClinicFlow: něco se nepovedlo</h1>
        <p>Aplikaci se nepodařilo načíst. Zkuste to znovu, případně obnovte stránku.</p>
        <button type="button" onClick={reset} style={{ minHeight: 44, padding: "0 20px", fontWeight: 600 }}>Zkusit znovu</button>
      </body>
    </html>
  );
}
