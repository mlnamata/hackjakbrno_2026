"use client";

// Přepínač vzhledu: světlý (výchozí), tmavý, podle systému. Volba se pamatuje v tomto prohlížeči.
import { useEffect, useState } from "react";

type Theme = "light" | "dark" | "system";
const OPTIONS: [Theme, string][] = [["light", "Světlý"], ["dark", "Tmavý"], ["system", "Systém"]];

function apply(t: Theme) {
  const dark = t === "dark" || (t === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

/** Pacientský tablet a aplikace jsou vždy světlé. Inline skript v layoutu to řeší jen při načtení stránky, tohle
 *  i při přechodu z tmavého kiosku sestry (klientská navigace); po odchodu se vrátí uložené téma. */
export function useForceLight() {
  useEffect(() => {
    document.documentElement.classList.remove("dark");
    return () => {
      let t: Theme = "light";
      try { t = (localStorage.getItem("sf-theme") as Theme) || "light"; } catch { /* bez úložiště */ }
      apply(t);
    };
  }, []);
}

export function ThemeToggle({ className = "" }: { className?: string }) {
  const [theme, setTheme] = useState<Theme>("light");

  useEffect(() => {
    Promise.resolve().then(() => {
      try { setTheme((localStorage.getItem("sf-theme") as Theme) || "light"); } catch { /* bez úložiště */ }
    });
  }, []);

  useEffect(() => {
    if (theme !== "system") return;
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const on = () => apply("system");
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [theme]);

  function choose(t: Theme) {
    setTheme(t);
    try { localStorage.setItem("sf-theme", t); } catch { /* bez úložiště */ }
    apply(t);
  }

  return (
    <div role="group" aria-label="Vzhled aplikace" className={`inline-flex rounded-lg border border-line p-0.5 text-sm ${className}`}>
      {OPTIONS.map(([v, l]) => (
        <button key={v} type="button" aria-pressed={theme === v} onClick={() => choose(v)}
          className={`min-h-11 flex-1 rounded-md px-3 ${theme === v ? "bg-primary-soft font-medium text-foreground" : "text-muted hover:text-foreground"}`}>
          {l}
        </button>
      ))}
    </div>
  );
}
