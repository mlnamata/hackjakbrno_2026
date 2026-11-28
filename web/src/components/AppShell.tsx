"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, type ReactNode } from "react";

const NAV = [
  { href: "/", label: "Přehled" },
  { href: "/pacienti", label: "Pacienti" },
  { href: "/import", label: "Import" },
  { href: "/kiosk", label: "Dotazník (QR)" },
  { href: "/integrace", label: "Integrace NIS" },
  { href: "/vyzkum", label: "Výzkum" },
];

function Nav({ path }: { path: string | null }) {
  return (
    <nav aria-label="Hlavní navigace" className="flex flex-wrap gap-1 md:flex-col">
      {NAV.map((n) => {
        const active = path !== null && (n.href === "/" ? path === "/" : path.startsWith(n.href));
        return (
          <Link key={n.href} href={n.href} aria-current={active ? "page" : undefined}
            className={`rounded-xl px-3.5 py-2.5 text-[0.95rem] ${active ? "bg-primary-soft font-semibold text-primary" : "text-muted hover:bg-surface hover:text-foreground"}`}>
            {n.label}
          </Link>
        );
      })}
    </nav>
  );
}

function ActiveNav() {
  return <Nav path={usePathname()} />;
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-surface md:flex">
      <aside className="border-b border-line bg-white md:sticky md:top-0 md:flex md:h-screen md:w-60 md:shrink-0 md:flex-col md:border-b-0 md:border-r">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 md:flex-1 md:flex-col md:items-stretch md:gap-6 md:px-4 md:py-6">
          <Link href="/" className="flex flex-col px-1">
            <span className="text-xl font-semibold text-primary">SomnoFlow</span>
            <span className="hidden text-sm text-muted md:block">Spánkové centrum FN Brno</span>
          </Link>
          <Suspense fallback={<Nav path={null} />}>
            <ActiveNav />
          </Suspense>
          <form action="/api/auth/logout" method="post" className="ml-auto md:ml-0 md:mt-auto">
            <button type="submit" className="w-full rounded-xl px-3.5 py-2.5 text-left text-[0.95rem] text-muted hover:bg-surface hover:text-foreground">Odhlásit</button>
          </form>
          <p className="hidden rounded-xl bg-primary-soft p-3 text-sm leading-snug text-muted md:block">Demo prostředí. Zobrazena jsou jen syntetická data a pseudonymy.</p>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 md:px-8 md:py-8"><div className="mx-auto max-w-6xl">{children}</div></main>
    </div>
  );
}
