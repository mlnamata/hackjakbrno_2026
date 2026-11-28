"use client";

// Pomůcky a ePoukazy jsou v sidebaru jedna kategorie; tyto záložky přepínají mezi jejími stránkami.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

const TABS = [
  { href: "/pomucky", label: "Pomůcky" },
  { href: "/epoukaz", label: "ePoukazy", hideFor: "admin" }, // správce ePoukaz nevystavuje (auth.ts)
];

export function AidsTabs() {
  const path = usePathname() ?? "";
  const [role, setRole] = useState<string | null>(null);
  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" }).then((r) => r.json()).then((m) => setRole(m.role ?? null)).catch(() => {});
  }, []);
  return (
    <nav aria-label="Pomůcky a ePoukazy" className="mb-5 flex gap-1 border-b border-line">
      {TABS.filter((t) => t.hideFor !== role).map((t) => {
        const active = path.startsWith(t.href);
        return (
          <Link key={t.href} href={t.href} aria-current={active ? "page" : undefined} data-testid={`aids-tab-${t.href.slice(1)}`}
            className={`-mb-px inline-flex min-h-11 items-center border-b-2 px-4 font-semibold ${active ? "border-primary text-primary" : "border-transparent text-muted hover:text-foreground"}`}>
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
