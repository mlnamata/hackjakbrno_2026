"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { KIOSK_SEARCH_EVENT, PatientSearch } from "@/components/patient-search";
import { useUnreadMessages } from "@/components/doctor-messages";
import { ThemeToggle } from "@/components/theme-toggle";
import { SubmissionToasts } from "@/components/submission-toast";
import { AidRequestToasts } from "@/components/aid-request-toast";
import { ToastStack } from "@/components/toast";
import { Logo, Wordmark } from "@/components/logo";
import { setTabletMode } from "@/lib/device";
import { PURPOSES, SUGAR_ENABLED, purposeFromPath, rememberPurpose, type Purpose } from "@/lib/purpose";
import { PurposeSwitch } from "@/components/diabetes-ui";
import { ArrowLeftRight, Bell, CalendarDays, Search, ChevronsUpDown, ClipboardList, FlaskConical, KeyRound, FilePenLine, FileUp, LayoutGrid, LogOut, MessagesSquare, Package, Settings, Tablet, Users, type LucideIcon, UserCog } from "@/components/icons";

type Role = "admin" | "doctor" | "nurse" | "demo";
type Item = { href: string; label: string; icon: LucideIcon; roles: Role[]; also?: string[] }; // also: další cesty téže kategorie
type Group = { title?: string; items: Item[] };
const ALL: Role[] = ["admin", "doctor", "nurse", "demo"];
// Sidebar: každodenní práce na klinice, seskupená podle toho, k čemu slouží. Systémové stránky jsou v menu profilu dole.
const NAV: Group[] = [
  { items: [
    { href: "/", label: "Přehled", icon: LayoutGrid, roles: ALL },
    { href: "/pacienti", label: "Pacienti", icon: Users, roles: ALL },
    { href: "/kalendar", label: "Kalendář", icon: CalendarDays, roles: ALL },
  ] },
  { title: "Pacienti", items: [
    { href: "/zpravy-pacientu", label: "Zprávy pacientů", icon: MessagesSquare, roles: ALL },
    { href: "/kiosk", label: "Dotazník pro pacienta", icon: Tablet, roles: ALL },
    // Pomůcky a ePoukazy jsou jedna kategorie, mezi stránkami přepínají záložky (components/aids-tabs.tsx)
    { href: "/pomucky", label: "Pomůcky a ePoukazy", icon: Package, roles: ALL, also: ["/epoukaz"] },
    { href: "/objednavky", label: "Objednávky", icon: ClipboardList, roles: ALL },
  ] },
  { title: "Dokumenty a data", items: [
    { href: "/dokument", label: "Tvorba dokumentu", icon: FilePenLine, roles: ALL },
    { href: "/import", label: "Import dat", icon: FileUp, roles: ALL },
    { href: "/vyzkum", label: "Výzkum a kohorty", icon: FlaskConical, roles: ["admin", "doctor", "demo"] },
  ] },
];
// Cukr (náhled modulu diabetologie, /diabetes): zatím jen přehled a pacienti, zbytek jádra sdílí se Spánkem.
const NAV_SUGAR: Group[] = [
  { items: [
    { href: "/diabetes", label: "Přehled", icon: LayoutGrid, roles: ALL },
    { href: "/diabetes/pacienti", label: "Pacienti", icon: Users, roles: ALL },
  ] },
];
const HOMES = ["/", "/diabetes"];
const SYSTEM: Item[] = [
  { href: "/integrace", label: "Integrace NIS", icon: ArrowLeftRight, roles: ["admin", "doctor", "demo"] },
  { href: "/nastaveni", label: "Nastavení", icon: Settings, roles: ["admin", "doctor"] },
  { href: "/uzivatele", label: "Uživatelé", icon: UserCog, roles: ["admin"] },
];
const ROLE_CS: Record<Role, string> = { admin: "Správce", doctor: "Lékař", nurse: "Sestra", demo: "Porota (demo)" };

/** „Toto zařízení je tablet“ (dřív na přihlašovací stránce): pojmenovat a přepnout zařízení do režimu tablet,
 *  kde čeká, až mu personál pošle dotazník. Tablet se nepřihlašuje heslem. */
function TabletModeItem({ onDone }: { onDone: () => void }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const row = "flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-[0.95rem] text-foreground/80 hover:bg-surface hover:text-foreground";
  if (!open) return (
    <button type="button" onClick={() => setOpen(true)} className={row} data-testid="menu-tablet">
      <Tablet aria-hidden="true" className="size-[18px] shrink-0" strokeWidth={2} /> Toto zařízení je tablet
    </button>
  );
  return (
    <form className="flex flex-col gap-2 rounded-md bg-surface p-2" data-testid="menu-tablet-form"
      onSubmit={(e) => { e.preventDefault(); const n = name.replace(/\s+/g, " ").trim(); if (!n) return; setTabletMode(n); onDone(); router.push("/tablet"); }}>
      <label htmlFor="menu-tablet-name" className="text-sm font-semibold">Název tabletu</label>
      <input id="menu-tablet-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="např. Ambulance 2" autoFocus
        className="h-11 rounded-md border border-line bg-white px-3 text-[16px]" data-testid="menu-tablet-name" />
      <p className="text-xs text-muted">Tablet pak jen čeká, až mu personál pošle dotazník. Zrušit jde na tabletu „Pro personál“.</p>
      <div className="flex gap-2">
        <button type="submit" disabled={!name.trim()} className="h-10 flex-1 rounded-md bg-primary text-sm font-semibold text-white disabled:opacity-50">Spustit tablet</button>
        <button type="button" onClick={() => setOpen(false)} className="h-10 rounded-md px-3 text-sm font-semibold text-primary">Zpět</button>
      </div>
    </form>
  );
}

/** Profil dole v sidebaru: po kliknutí menu nahoru (na mobilu dolů) se systémovými stránkami, vzhledem a odhlášením. */
function ProfileMenu({ me }: { me: { role: Role; label: string; ownPassword?: boolean } | null }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", esc); };
  }, [open]);
  const items = SYSTEM.filter((n) => me && n.roles.includes(me.role));
  const sysActive = items.some((n) => path?.startsWith(n.href));
  const initials = (me?.label ?? "?").replace(/^(MUDr|MVDr|Mgr|Bc)\.\s*/i, "").replace(/\([^)]*\)/g, "").split(/\s+/).map((w) => w.match(/\p{L}/u)?.[0] ?? "").join("").slice(0, 2).toUpperCase() || "?";
  return (
    <div ref={ref} className="relative shrink-0 px-4 py-3 lg:border-t lg:border-line lg:px-3 lg:py-2">
      {open && (
        <div id="profile-menu" data-testid="profile-menu"
          className="absolute right-4 top-full z-50 mt-1 w-64 rounded-lg border border-line bg-background p-1.5 shadow-[var(--shadow-lift)] lg:inset-x-3 lg:bottom-full lg:top-auto lg:mb-1 lg:mt-0 lg:w-auto">
          {items.length > 0 && (
            <nav aria-label="Systém">
              <ul className="flex flex-col gap-0.5">
                {items.map((n) => {
                  const active = path?.startsWith(n.href) ?? false;
                  return (
                    <li key={n.href}>
                      <Link href={n.href} onClick={() => setOpen(false)} aria-current={active ? "page" : undefined}
                        className={`flex min-h-11 items-center gap-3 rounded-md px-3 text-[0.95rem] ${active ? "bg-primary-soft font-semibold text-primary" : "text-foreground/80 hover:bg-surface hover:text-foreground"}`}>
                        <n.icon aria-hidden="true" className="size-[22px] shrink-0" />
                        <span className="truncate">{n.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>
          )}
          {me?.ownPassword && ( // jen účty od správce; Lékař, Sestra a správce z prostředí heslo tady nemění
            <Link href="/zmena-hesla" onClick={() => setOpen(false)}
              className={`flex min-h-11 items-center gap-3 rounded-md px-3 text-[0.95rem] text-foreground/80 hover:bg-surface hover:text-foreground ${items.length ? "mt-1 border-t border-line pt-1" : ""}`}>
              <KeyRound aria-hidden="true" className="size-[18px] shrink-0" strokeWidth={2} /> Změnit heslo
            </Link>
          )}
          <div className="mt-1 border-t border-line pt-1"><TabletModeItem onDone={() => setOpen(false)} /></div>
          <div className="mt-1 border-t border-line px-1 py-2"><ThemeToggle /></div>
          <form action="/api/auth/logout" method="post" className="border-t border-line pt-1">
            <button type="submit" className="flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-[0.95rem] font-semibold text-primary hover:bg-primary-soft">
              <LogOut aria-hidden="true" className="size-[18px] shrink-0" /> Odhlásit
            </button>
          </form>
        </div>
      )}
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="profile-menu"
        data-testid="profile-button"
        className={`flex min-h-11 w-full min-w-0 items-center gap-2.5 rounded-md px-2 text-left hover:bg-surface ${open || sysActive ? "bg-surface" : ""}`}>
        <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full border border-line bg-surface text-[0.75rem] font-bold text-foreground">{initials}</span>
        <span className="hidden min-w-0 flex-1 lg:block">
          <span className="block truncate text-[0.88rem] font-semibold text-foreground">{me?.label ?? "Přihlašuji…"}</span>
          {me && me.label !== ROLE_CS[me.role] && <span className="block truncate text-[0.75rem] text-muted">{ROLE_CS[me.role]}</span>}
        </span>
        {/* název tlačítka = viditelný text + popis pro čtečky (WCAG 2.5.3 Label in Name) */}
        <span className="sr-only lg:hidden">{me?.label ?? "Přihlašuji…"}</span>
        <span className="sr-only">: profil a nastavení</span>
        <ChevronsUpDown aria-hidden="true" className="hidden size-4 shrink-0 text-muted lg:block" />
      </button>
    </div>
  );
}

/** Položka menu: tenká ikona, aktivní stránku značí svislá čárka u okraje a tučné písmo, žádná barevná pilulka. */
function NavLink({ n, active, badge }: { n: Item; active: boolean; badge?: ReactNode }) {
  return (
    <Link href={n.href} aria-current={active ? "page" : undefined}
      className={`relative flex min-h-10 items-center gap-2.5 rounded-md px-2.5 text-[0.9rem] lg:min-h-9 ${active
        ? "bg-surface font-semibold text-foreground before:absolute before:-left-3 before:top-1.5 before:bottom-1.5 before:w-[3px] before:rounded-r before:bg-primary"
        : "font-medium text-foreground/75 hover:bg-surface hover:text-foreground"}`}>
      <n.icon aria-hidden="true" weight="regular" className={`size-[18px] shrink-0 ${active ? "text-primary" : "text-muted"}`} />
      <span className="truncate">{n.label}</span>
      {badge}
    </Link>
  );
}

function Count({ n, tone, label, testId }: { n: number; tone: "bad" | "neutral"; label: string; testId?: string }) {
  return (
    <span aria-label={label} data-testid={testId}
      className={`ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded px-1 text-[0.72rem] font-bold tabular-nums ${tone === "bad" ? "bg-bad text-white" : "bg-line text-foreground"}`}>{n}</span>
  );
}

function Nav({ path, role, unread = 0, threads = 0 }: { path: string | null; role: Role | null; unread?: number; threads?: number }) {
  const nav = purposeFromPath(path) === "sugar" ? NAV_SUGAR : NAV;
  return (
    <nav aria-label="Hlavní navigace" className="flex flex-wrap gap-1 lg:flex-col lg:gap-5">
      {nav.map((g, gi) => {
        const items = g.items.filter((n) => role === null || n.roles.includes(role));
        if (!items.length) return null;
        return (
          <div key={gi} className="contents lg:block">
            {g.title && <p className="mb-1 hidden px-2.5 text-[0.75rem] font-semibold text-muted lg:block">{g.title}</p>}
            <ul className="contents lg:flex lg:flex-col lg:gap-px">
              {items.map((n) => {
                const active = path !== null && (HOMES.includes(n.href) ? path === n.href : [n.href, ...(n.also ?? [])].some((h) => path.startsWith(h)));
                const badge = n.href === "/zpravy-pacientu" && threads > 0
                  ? <Count n={threads} tone="neutral" label={`${threads} zpráv čeká na odpověď`} testId="nav-threads" />
                  : n.href === "/" && unread > 0 ? <Count n={unread} tone="bad" label={`${unread} nepřečtených zpráv pro lékaře`} /> : undefined;
                return <li key={n.href}><NavLink n={n} active={active} badge={badge} /></li>;
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

function ActiveNav({ role, unread }: { role: Role | null; unread: number }) {
  const path = usePathname();
  const [threads, setThreads] = useState(0);
  const sugar = purposeFromPath(path) === "sugar";
  useEffect(() => { // počet zpráv od pacientů čekajících na odpověď (při změně stránky a každou minutu)
    if (!role || sugar) return; // v Cukru položka Zprávy pacientů není
    let on = true;
    const tick = () => fetch("/api/v1/threads/unread-count", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (on && d) setThreads(d.open ?? 0); }).catch(() => undefined);
    void tick();
    const t = setInterval(tick, 60_000);
    return () => { on = false; clearInterval(t); };
  }, [role, path, sugar]);
  return <Nav path={path} role={role} unread={unread} threads={threads} />;
}

/** Logo vede na úvod právě zvoleného účelu. */
function HomeLink({ purpose }: { purpose: Purpose }) {
  return (
    <Link href={PURPOSES[purpose].home} className="flex items-center gap-2.5 rounded-md px-2.5">
      <Logo size={26} />
      <span className="flex flex-col leading-tight">
        <Wordmark className="text-[1.05rem]" />
        <span className="text-[0.75rem] text-muted">{purpose === "sugar" ? "Diabetologie" : "Spánkové centrum"}</span>
      </span>
    </Link>
  );
}
function ActiveHomeLink() {
  return <HomeLink purpose={purposeFromPath(usePathname())} />;
}

/** Přepínač Spánek / Cukr v menu: přejde na úvod druhého účelu a zapamatuje volbu pro příští přihlášení. */
function ActivePurposeSwitch() {
  const path = usePathname();
  const router = useRouter();
  const current = purposeFromPath(path);
  return (
    <div className="min-w-44 lg:min-w-0">
      <PurposeSwitch size="sm" value={current} label="Účel aplikace: Spánek nebo Cukr"
        onChange={(p) => { if (p === current) return; rememberPurpose(p); router.push(PURPOSES[p].home); }} />
      {current === "sugar" && <p className="mt-1.5 hidden px-1 text-[0.8rem] text-muted lg:block">Cukr je náhled na syntetických datech.</p>}
    </div>
  );
}

/** Horní lišta: vyhledání pacienta (Alt+P) jako obyčejné pole a zvonek se zprávami pro lékaře. */
function TopBar({ unread, onSearch }: { unread: number; onSearch: () => void }) {
  return (
    <div className="no-print mb-5 flex items-center gap-3">
      <button type="button" onClick={onSearch} data-testid="topbar-search"
        className="flex min-h-10 min-w-0 flex-1 items-center gap-2.5 rounded-md border border-line bg-white px-3 text-left transition hover:border-muted lg:max-w-xl">
        <Search aria-hidden="true" weight="regular" className="size-[18px] shrink-0 text-muted" />
        <span className="min-w-0 flex-1 truncate text-[0.9rem] text-muted">Hledat pacienta: jméno, rodné číslo, pseudonym</span>
        <kbd className="hidden shrink-0 rounded border border-line px-1.5 font-mono text-[0.72rem] text-muted sm:inline">Alt+P</kbd>
      </button>
      <Link href="/" aria-label={unread ? `${unread} nepřečtených zpráv pro lékaře` : "Zprávy pro lékaře: nic nového"}
        className="relative ml-auto grid size-10 shrink-0 place-items-center rounded-md text-muted hover:bg-white hover:text-foreground">
        <Bell aria-hidden="true" weight="regular" className="size-5" />
        {unread > 0 && <span aria-hidden="true" className="absolute right-2 top-2 size-2 rounded-full bg-bad" />}
      </Link>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<{ role: Role; label: string; ownPassword?: boolean } | null>(null);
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
  const openSearch = () => {
    if (window.location.pathname.startsWith("/kiosk")) window.dispatchEvent(new Event(KIOSK_SEARCH_EVENT)); // výběr pro dotazník
    else setSearchOpen(true);
  };
  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then(setMe).catch(() => setMe(null));
  }, []);
  return (
    <div className="app-canvas min-h-dvh lg:flex">
      <a href="#obsah" className="sr-only z-[60] rounded-md bg-primary px-4 py-3 font-semibold text-white focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Přeskočit na obsah</a>
      <aside aria-label="Navigace aplikace" className="relative z-40 flex items-start border-b border-line bg-background lg:sticky lg:top-0 lg:h-dvh lg:w-60 lg:shrink-0 lg:flex-col lg:items-stretch lg:border-b-0 lg:border-r">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 lg:flex-col lg:flex-nowrap lg:items-stretch lg:gap-5 lg:overflow-y-auto lg:overflow-x-hidden lg:px-3 lg:pb-4 lg:pt-4">
          <Suspense fallback={<HomeLink purpose="sleep" />}>
            <ActiveHomeLink />
          </Suspense>
          {SUGAR_ENABLED && (
            <Suspense fallback={<div className="h-11" />}>
              <ActivePurposeSwitch />
            </Suspense>
          )}
          <div className="order-last basis-full lg:order-none lg:basis-auto">
            <Suspense fallback={<Nav path={null} role={null} />}>
              <ActiveNav role={me?.role ?? null} unread={unread} />
            </Suspense>
          </div>
        </div>
        <Suspense fallback={<div className="min-h-[4.5rem] shrink-0 lg:border-t lg:border-line" />}>
          <ProfileMenu me={me} />
        </Suspense>
      </aside>
      <main id="obsah" tabIndex={-1} className="min-w-0 flex-1 px-4 py-5 lg:px-8 lg:py-5">
        <div className="mx-auto max-w-7xl">
          <TopBar unread={unread} onSearch={openSearch} />
          {children}
        </div>
      </main>
      <PatientSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
      <ToastStack>
        <SubmissionToasts />
        <AidRequestToasts />
      </ToastStack>
    </div>
  );
}
