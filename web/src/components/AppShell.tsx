"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { useUnreadMessages } from "@/components/doctor-messages";

type Role = "doctor" | "nurse";
const NAV: { href: string; label: string; roles: Role[] }[] = [
  { href: "/", label: "Přehled", roles: ["doctor", "nurse"] },
  { href: "/pacienti", label: "Pacienti", roles: ["doctor", "nurse"] },
  { href: "/import", label: "Import", roles: ["doctor", "nurse"] },
  { href: "/kiosk", label: "Dotazník (QR, tablet)", roles: ["doctor", "nurse"] },
  { href: "/integrace", label: "Integrace NIS", roles: ["doctor"] },
  { href: "/vyzkum", label: "Výzkum", roles: ["doctor"] },
  { href: "/nastaveni", label: "Nastavení", roles: ["doctor"] },
];

function Nav({ path, role, unread = 0 }: { path: string | null; role: Role | null; unread?: number }) {
  return (
    <nav aria-label="Hlavní navigace" className="flex flex-wrap gap-1 md:flex-col">
      {NAV.filter((n) => role === null || n.roles.includes(role)).map((n) => {
        const active = path !== null && (n.href === "/" ? path === "/" : path.startsWith(n.href));
        return (
          <Link key={n.href} href={n.href} aria-current={active ? "page" : undefined}
            className={`rounded-xl px-3.5 py-2.5 text-[0.95rem] ${active ? "bg-primary-soft font-semibold text-primary" : "text-muted hover:bg-surface hover:text-foreground"}`}>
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
  const { rows: unreadRows } = useUnreadMessages(me?.role === "doctor");
  const unread = unreadRows.length;
  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then(setMe).catch(() => setMe(null));
  }, []);
  return (
    <div className="min-h-screen bg-surface md:flex">
      <aside className="border-b border-line bg-white md:sticky md:top-0 md:flex md:h-screen md:w-60 md:shrink-0 md:flex-col md:border-b-0 md:border-r">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 md:flex-1 md:flex-col md:items-stretch md:gap-6 md:px-4 md:py-6">
          <Link href="/" className="flex flex-col px-1">
            <span className="text-xl font-semibold text-primary">SomnoFlow</span>
            <span className="hidden text-sm text-muted md:block">Spánkové centrum FN Brno</span>
          </Link>
          <Suspense fallback={<Nav path={null} role={null} />}>
            <ActiveNav role={me?.role ?? null} unread={unread} />
          </Suspense>
          <form action="/api/auth/logout" method="post" className="ml-auto md:ml-0 md:mt-auto">
            {me && <p className="mb-1 px-3.5 text-sm text-muted">Přihlášen: <strong className="text-foreground">{me.label}</strong></p>}
            <button type="submit" className="w-full rounded-xl px-3.5 py-2.5 text-left text-[0.95rem] text-muted hover:bg-surface hover:text-foreground">Odhlásit</button>
          </form>
          <p className="hidden rounded-xl bg-primary-soft p-3 text-sm leading-snug text-muted md:block">Demo prostředí. Zobrazena jsou jen syntetická data a pseudonymy.</p>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 md:px-8 md:py-8"><div className="mx-auto max-w-6xl">{children}</div></main>
    </div>
  );
}
