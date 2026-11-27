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
    <nav aria-label="Hlavní navigace" className="flex flex-wrap gap-1">
      {NAV.map((n) => {
        const active = path !== null && (n.href === "/" ? path === "/" : path.startsWith(n.href));
        return (
          <Link key={n.href} href={n.href} aria-current={active ? "page" : undefined}
            className={`rounded-lg px-3 py-2 text-[0.95rem] ${active ? "bg-primary-soft font-semibold text-primary" : "text-muted hover:text-foreground"}`}>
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
    <div className="min-h-screen bg-surface">
      <header className="sticky top-0 z-10 border-b border-line bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <Link href="/" className="flex items-baseline gap-2">
            <span className="text-xl font-semibold text-primary">SomnoFlow</span>
            <span className="hidden text-sm text-muted sm:inline">Spánkové centrum FN Brno</span>
          </Link>
          <Suspense fallback={<Nav path={null} />}>
            <ActiveNav />
          </Suspense>
          <form action="/api/auth/logout" method="post" className="ml-auto">
            <button type="submit" className="rounded-lg px-3 py-2 text-[0.95rem] text-muted hover:text-foreground">Odhlásit</button>
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </div>
  );
}
