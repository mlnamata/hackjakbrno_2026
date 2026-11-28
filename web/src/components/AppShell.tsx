"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { useUnreadMessages } from "@/components/doctor-messages";
import { ThemeToggle } from "@/components/theme-toggle";

type Role = "doctor" | "nurse" | "demo";
const NAV: { href: string; label: string; roles: Role[] }[] = [
  { href: "/", label: "Přehled", roles: ["doctor", "nurse", "demo"] },
  { href: "/pacienti", label: "Pacienti", roles: ["doctor", "nurse", "demo"] },
  { href: "/import", label: "Import", roles: ["doctor", "nurse", "demo"] },
  { href: "/kiosk", label: "Dotazník (QR, tablet)", roles: ["doctor", "nurse", "demo"] },
  { href: "/integrace", label: "Integrace NIS", roles: ["doctor", "demo"] },
  { href: "/vyzkum", label: "Výzkum", roles: ["doctor", "demo"] },
  { href: "/nastaveni", label: "Nastavení", roles: ["doctor"] },
];

function Nav({ path, role, unread = 0 }: { path: string | null; role: Role | null; unread?: number }) {
  return (
    <nav aria-label="Hlavní navigace" className="flex flex-wrap gap-1 md:flex-col">
      {NAV.filter((n) => role === null || n.roles.includes(role)).map((n) => {
        const active = path !== null && (n.href === "/" ? path === "/" : path.startsWith(n.href));
        return (
          <Link key={n.href} href={n.href} aria-current={active ? "page" : undefined}
            className={`flex items-center rounded-lg px-3 py-2.5 text-[0.95rem] ${active ? "bg-primary-soft font-medium text-foreground" : "text-muted hover:bg-primary-soft hover:text-foreground"}`}>
            {n.label}
            {n.href === "/" && unread > 0 && (
              <span className="ml-2 inline-flex min-w-6 items-center justify-center rounded-full bg-red-600 px-1.5 text-sm font-semibold text-white" aria-label={`${unread} nepřečtených zpráv pro lékaře`}>{unread}</span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

function ActiveNav({ role, unread }: { role: Role | null; unread: number }) {
  return <Nav path={usePathname()} role={role} unread={unread} />;
}

export function AppShell({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<{ role: Role; label: string } | null>(null);
  const { rows: unreadRows } = useUnreadMessages(me?.role === "doctor" || me?.role === "demo");
  const unread = unreadRows.length;
  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then(setMe).catch(() => setMe(null));
  }, []);
  return (
    <div className="min-h-dvh bg-background md:flex">
      <aside className="border-b border-line bg-background md:sticky md:top-0 md:flex md:h-dvh md:overflow-y-auto md:w-60 md:shrink-0 md:flex-col md:border-b-0 md:border-r">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 md:flex-1 md:flex-col md:items-stretch md:gap-6 md:px-4 md:py-6">
          <Link href="/" className="flex flex-col px-1">
            <span className="flex items-center gap-2 text-lg font-semibold tracking-tight text-foreground">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z" fill="currentColor" /></svg>
              SomnoFlow
            </span>
            <span className="hidden pl-7 text-sm text-muted md:block">Spánkové centrum FN Brno</span>
          </Link>
          <Suspense fallback={<Nav path={null} role={null} />}>
            <ActiveNav role={me?.role ?? null} unread={unread} />
          </Suspense>
          <ThemeToggle className="md:hidden" />
          <form action="/api/auth/logout" method="post" className="ml-auto md:ml-0 md:mt-auto">
            {me && <p className="mb-1 px-3 text-sm text-muted">Přihlášen: <strong className="font-medium text-foreground">{me.label}</strong></p>}
            <button type="submit" className="w-full rounded-lg px-3 py-2.5 text-left text-[0.95rem] text-muted hover:bg-primary-soft hover:text-foreground">Odhlásit</button>
          </form>
          <ThemeToggle className="hidden md:inline-flex" />
        </div>
      </aside>
      <main className="min-w-0 flex-1 bg-surface px-4 py-6 md:px-8 md:py-8">
        {me?.role === "demo" && (
          <p role="note" className="mx-auto mb-4 max-w-6xl rounded-lg border border-line bg-white px-4 py-2.5 text-[0.95rem] text-foreground">
            <strong>Demo pro porotu.</strong> Syntetická data a pseudonymy. <Link href="/demo" className="font-semibold underline underline-offset-2">Průvodce a soubory k nahrání</Link>
          </p>
        )}
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>
    </div>
  );
}
