"use client";

// Přepínač vzhledu: světlý (výchozí), tmavý, podle systému. Volba se pamatuje v tomto prohlížeči.
import { useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "@/components/icons";

type Theme = "light" | "dark" | "system";
const OPTIONS: [Theme, string, typeof Sun][] = [["light", "Světlý", Sun], ["dark", "Tmavý", Moon], ["system", "Systém", Monitor]];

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

export function ThemeToggle({ className = "", labels = false }: { className?: string; labels?: boolean }) {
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
    <div role="group" aria-label="Vzhled aplikace" className={`inline-flex rounded-lg bg-surface p-1 text-[0.85rem] ${className}`}>
      {OPTIONS.map(([v, l, Icon]) => (
        <button key={v} type="button" aria-pressed={theme === v} onClick={() => choose(v)} title={l}
          className={`inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-md px-2.5 ${theme === v ? "bg-background font-semibold text-foreground shadow-[0_0_0_1px_var(--line)]" : "text-muted hover:text-foreground"}`}>
          <Icon aria-hidden="true" className="size-4" /><span className={labels ? "" : "sr-only"}>{l}</span>
        </button>
      ))}
    </div>
  );
}
