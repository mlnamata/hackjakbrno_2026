"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { KIOSK_SEARCH_EVENT, PatientSearch } from "@/components/patient-search";
import { useUnreadMessages } from "@/components/doctor-messages";
import { ThemeToggle } from "@/components/theme-toggle";
import { Logo } from "@/components/logo";
import { ArrowLeftRight, CalendarDays, ReceiptText, FilePenLine, FileUp, LayoutGrid, MessagesSquare, Package, Search, Settings, Tablet, Users, type LucideIcon, UserCog } from "lucide-react";

type Role = "admin" | "doctor" | "nurse" | "demo";
type Item = { href: string; label: string; icon: LucideIcon; roles: Role[] };
// Dvě skupiny: každodenní práce na klinice a systém (docs/24 §3.3).
const NAV: Item[][] = [
  [
    { href: "/", label: "Přehled", icon: LayoutGrid, roles: ["admin", "doctor", "nurse", "demo"] },
    { href: "/pacienti", label: "Pacienti", icon: Users, roles: ["admin", "doctor", "nurse", "demo"] },
    { href: "/kiosk", label: "Dotazník pro pacienta", icon: Tablet, roles: ["admin", "doctor", "nurse", "demo"] },
    { href: "/zpravy-pacientu", label: "Zprávy pacientů", icon: MessagesSquare, roles: ["admin", "doctor", "nurse", "demo"] },
    { href: "/kalendar", label: "Kalendář", icon: CalendarDays, roles: ["admin", "doctor", "nurse", "demo"] },
    { href: "/epoukaz", label: "ePoukaz", icon: ReceiptText, roles: ["doctor", "nurse", "demo"] },
    { href: "/pomucky", label: "Pomůcky", icon: Package, roles: ["admin", "doctor", "nurse", "demo"] },
    { href: "/import", label: "Import dat", icon: FileUp, roles: ["admin", "doctor", "nurse", "demo"] },
    { href: "/dokument", label: "Tvorba dokumentu", icon: FilePenLine, roles: ["admin", "doctor", "nurse", "demo"] },
  ],
  [
    { href: "/integrace", label: "Integrace NIS", icon: ArrowLeftRight, roles: ["admin", "doctor", "demo"] },
    { href: "/nastaveni", label: "Nastavení", icon: Settings, roles: ["admin", "doctor"] },
    { href: "/uzivatele", label: "Uživatelé", icon: UserCog, roles: ["admin"] },
  ],
];

function Nav({ path, role, unread = 0, threads = 0 }: { path: string | null; role: Role | null; unread?: number; threads?: number }) {
  return (
    <nav aria-label="Hlavní navigace" className="flex flex-wrap gap-1 lg:flex-col lg:gap-4">
      {NAV.map((group, gi) => (
        <ul key={gi} className={`flex flex-wrap gap-1 lg:flex-col ${gi ? "lg:border-t lg:border-line lg:pt-4" : ""}`}>
          {group.filter((n) => role === null || n.roles.includes(role)).map((n) => {
            const active = path !== null && (n.href === "/" ? path === "/" : path.startsWith(n.href));
            return (
              <li key={n.href}>
                <Link href={n.href} aria-current={active ? "page" : undefined}
                  className={`relative flex min-h-11 items-center gap-3 rounded-md px-3 text-[0.95rem] ${active ? "bg-primary-soft font-semibold text-primary before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-full before:bg-primary" : "text-foreground/80 hover:bg-surface hover:text-foreground"}`}>
                  <n.icon aria-hidden="true" className="size-[18px] shrink-0" strokeWidth={2} />
                  <span>{n.label}</span>
                  {n.href === "/zpravy-pacientu" && threads > 0 && (
                    <span className="ml-auto inline-flex min-w-6 items-center justify-center rounded-md bg-warn px-1.5 text-[0.8rem] font-bold text-white" aria-label={`${threads} zpráv čeká na odpověď`} data-testid="nav-threads">{threads}</span>
                  )}
                  {n.href === "/" && unread > 0 && (
                    <span className="ml-auto inline-flex min-w-6 items-center justify-center rounded-md bg-bad px-1.5 text-[0.8rem] font-bold text-white" aria-label={`${unread} nepřečtených zpráv pro lékaře`}>{unread}</span>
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
  const path = usePathname();
  const [threads, setThreads] = useState(0);
  useEffect(() => { // počet zpráv od pacientů čekajících na odpověď (při změně stránky a každou minutu)
    if (!role) return;
    let on = true;
    const tick = () => fetch("/api/v1/threads/unread-count", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (on && d) setThreads(d.open ?? 0); }).catch(() => undefined);
    void tick();
    const t = setInterval(tick, 60_000);
    return () => { on = false; clearInterval(t); };
  }, [role, path]);
  return <Nav path={path} role={role} unread={unread} threads={threads} />;
}

export function AppShell({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<{ role: Role; label: string } | null>(null);
  const { rows: unreadRows } = useUnreadMessages(me?.role === "admin" || me?.role === "doctor" || me?.role === "demo");
  const unread = unreadRows.length;
  const [searchOpen, setSearchOpen] = useState(false);
  // Alt+P otevře vyhledání pacienta odkudkoli (jako v nemocničním systému); event.code kvůli české klávesnici
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.altKey && e.code === "KeyP")) return;
      e.preventDefault();
      if (window.location.pathname.startsWith("/kiosk")) window.dispatchEvent(new Event(KIOSK_SEARCH_EVENT)); // výběr pro dotazník
      else setSearchOpen(true);
    };
    const open = () => setSearchOpen(true);
    window.addEventListener("keydown", key);
    window.addEventListener("sf-patient-search", open);
    return () => { window.removeEventListener("keydown", key); window.removeEventListener("sf-patient-search", open); };
  }, []);
  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then(setMe).catch(() => setMe(null));
  }, []);
  return (
    <div className="app-canvas min-h-dvh lg:flex">
      <a href="#obsah" className="sr-only z-[60] rounded-md bg-primary px-4 py-3 font-semibold text-white focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Přeskočit na obsah</a>
      <aside aria-label="Navigace aplikace" className="border-b border-line bg-background lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-64 lg:shrink-0 lg:flex-col lg:border-b-0 lg:border-r">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 lg:flex-1 lg:flex-col lg:items-stretch lg:gap-6 lg:overflow-y-auto lg:px-3 lg:py-5">
          <Link href="/" className="flex items-center gap-3 rounded-lg px-1 py-1">
            <Logo />
            <span className="text-[1.1rem] font-bold leading-tight text-foreground">SomnoFlow</span>
          </Link>
          <button type="button" onClick={() => setSearchOpen(true)} data-testid="open-patient-search"
            className="flex min-h-11 items-center gap-3 rounded-md border border-line bg-surface px-3 text-[0.95rem] text-muted hover:border-primary hover:text-foreground lg:w-full">
            <Search aria-hidden="true" className="size-[18px] shrink-0" />
            <span className="whitespace-nowrap">Vyhledat pacienta</span>
            <kbd className="ml-auto hidden rounded border border-line bg-white px-1.5 text-[0.72rem] lg:inline">Alt+P</kbd>
          </button>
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
      <main id="obsah" tabIndex={-1} className="min-w-0 flex-1 px-4 py-6 lg:px-10 lg:py-9">
        {me?.role === "demo" && (
          <p role="note" className="mx-auto mb-5 max-w-6xl rounded-lg border border-dashed border-primary/40 bg-primary-soft px-4 py-2.5 text-[0.95rem] text-foreground">
            <strong>Demo pro porotu.</strong> Syntetická data, žádní skuteční pacienti. <Link href="/demo" className="font-semibold text-primary underline underline-offset-2">Průvodce a soubory k nahrání</Link>
          </p>
        )}
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>
      <PatientSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}
