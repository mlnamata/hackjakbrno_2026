"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { useUnreadMessages } from "@/components/doctor-messages";
import { ThemeToggle } from "@/components/theme-toggle";
import { Logo } from "@/components/logo";
import { IconTile } from "@/components/ui";
import { ArrowLeftRight, ChartNoAxesColumn, FilePenLine, FileUp, LayoutGrid, Settings, Tablet, Users, type LucideIcon } from "lucide-react";

type Role = "doctor" | "nurse" | "demo";
type Item = { href: string; label: string; icon: LucideIcon; roles: Role[] };
// Dvě skupiny: každodenní práce na klinice a systém (docs/24 §3.3).
const NAV: Item[][] = [
  [
    { href: "/", label: "Přehled", icon: LayoutGrid, roles: ["doctor", "nurse", "demo"] },
    { href: "/pacienti", label: "Pacienti", icon: Users, roles: ["doctor", "nurse", "demo"] },
    { href: "/kiosk", label: "Dotazník pro pacienta", icon: Tablet, roles: ["doctor", "nurse", "demo"] },
    { href: "/import", label: "Import dat", icon: FileUp, roles: ["doctor", "nurse", "demo"] },
    { href: "/dokument", label: "Tvorba dokumentu", icon: FilePenLine, roles: ["doctor", "nurse", "demo"] },
  ],
  [
    { href: "/integrace", label: "Integrace NIS", icon: ArrowLeftRight, roles: ["doctor", "demo"] },
    { href: "/vyzkum", label: "Výzkum", icon: ChartNoAxesColumn, roles: ["doctor", "demo"] },
    { href: "/nastaveni", label: "Nastavení", icon: Settings, roles: ["doctor"] },
  ],
];

function Nav({ path, role, unread = 0 }: { path: string | null; role: Role | null; unread?: number }) {
  return (
    <nav aria-label="Hlavní navigace" className="flex flex-wrap gap-1 lg:flex-col lg:gap-4">
      {NAV.map((group, gi) => (
        <ul key={gi} className={`flex flex-wrap gap-1 lg:flex-col ${gi ? "lg:border-t lg:border-line lg:pt-4" : ""}`}>
          {group.filter((n) => role === null || n.roles.includes(role)).map((n) => {
            const active = path !== null && (n.href === "/" ? path === "/" : path.startsWith(n.href));
            return (
              <li key={n.href}>
                <Link href={n.href} aria-current={active ? "page" : undefined}
                  className={`flex min-h-12 items-center gap-3 rounded-xl px-2.5 text-[0.95rem] transition ${active ? "bg-primary-soft font-semibold text-foreground" : "text-foreground/75 hover:bg-surface hover:text-foreground"}`}>
                  <IconTile icon={n.icon} solid={active} size="sm" />
                  <span>{n.label}</span>
                  {n.href === "/" && unread > 0 && (
                    <span className="ml-auto inline-flex min-w-6 items-center justify-center rounded-full bg-bad px-1.5 text-[0.8rem] font-bold text-white" aria-label={`${unread} nepřečtených zpráv pro lékaře`}>{unread}</span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      ))}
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
    <div className="app-canvas min-h-dvh lg:flex">
      <aside className="border-b border-line bg-background lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-[17.5rem] lg:shrink-0 lg:flex-col lg:border-b-0 lg:bg-transparent lg:p-4 lg:pr-0">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 lg:flex-1 lg:flex-col lg:items-stretch lg:gap-6 lg:overflow-y-auto lg:rounded-[var(--radius-card)] lg:border lg:border-line/70 lg:bg-white/80 lg:px-3 lg:py-5 lg:shadow-[var(--shadow-card)] lg:backdrop-blur">
          <Link href="/" className="flex items-center gap-3 rounded-lg px-1 py-1">
            <Logo />
            <span className="flex flex-col leading-tight">
              <span className="text-[1.1rem] font-bold text-foreground">SomnoFlow</span>
              <span className="hidden text-[0.82rem] text-muted lg:block">Spánkové centrum FN Brno</span>
            </span>
          </Link>
          <div className="order-last basis-full lg:order-none lg:basis-auto">
            <Suspense fallback={<Nav path={null} role={null} />}>
              <ActiveNav role={me?.role ?? null} unread={unread} />
            </Suspense>
          </div>
          <div className="ml-auto flex items-center gap-2 lg:ml-0 lg:mt-auto lg:flex-col lg:items-stretch lg:gap-3 lg:border-t lg:border-line lg:pt-4">
            <form action="/api/auth/logout" method="post" className="flex items-center justify-between gap-2">
              {me && <p className="px-1 text-[0.9rem] text-muted">Přihlášen <strong className="font-semibold text-foreground">{me.label}</strong></p>}
              <button type="submit" className="min-h-11 rounded-lg px-3 text-[0.9rem] font-semibold text-primary hover:bg-primary-soft">Odhlásit</button>
            </form>
            <ThemeToggle />
          </div>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 lg:px-10 lg:py-9">
        {me?.role === "demo" && (
          <p role="note" className="mx-auto mb-5 max-w-6xl rounded-lg border border-dashed border-primary/40 bg-primary-soft px-4 py-2.5 text-[0.95rem] text-foreground">
            <strong>Demo pro porotu.</strong> Syntetická data, žádní skuteční pacienti. <Link href="/demo" className="font-semibold text-primary underline underline-offset-2">Průvodce a soubory k nahrání</Link>
          </p>
        )}
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>
    </div>
  );
}
