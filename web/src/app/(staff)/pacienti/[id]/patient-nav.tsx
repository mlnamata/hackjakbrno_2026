"use client";

// Menu pacienta: přehled, složka, zprávy, dokumenty, kontrola, protokol, pomůcky, ePoukaz. Sestra vidí jen to, co smí.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Activity, ClipboardCheck, FilePenLine, FolderOpen, LayoutGrid, MessagesSquare, Moon, Package, ReceiptText, type LucideIcon } from "@/components/icons";
import { api } from "@/lib/api";

type Item = { href: (id: string) => string; label: string; icon: LucideIcon; match: (path: string, id: string) => boolean; nurse: boolean };
const ITEMS: Item[] = [
  { href: (id) => `/pacienti/${id}`, label: "Přehled", icon: LayoutGrid, match: (p, id) => p === `/pacienti/${id}`, nurse: true },
  { href: (id) => `/pacienti/${id}/vysetreni`, label: "Vyšetření", icon: Activity, match: (p) => p.includes("/vysetreni"), nurse: true },
  { href: (id) => `/pacienti/${id}/slozka`, label: "Složka", icon: FolderOpen, match: (p) => p.endsWith("/slozka"), nurse: true },
  { href: (id) => `/zpravy-pacientu?patient=${id}`, label: "Zprávy s pacientem", icon: MessagesSquare, match: () => false, nurse: true },
  { href: (id) => `/pacienti/${id}/dokument`, label: "Tvorba dokumentu", icon: FilePenLine, match: (p) => p.endsWith("/dokument"), nurse: true },
  { href: (id) => `/pacienti/${id}/kontrola`, label: "Kontrolní list", icon: ClipboardCheck, match: (p) => p.endsWith("/kontrola"), nurse: false },
  { href: (id) => `/pacienti/${id}/protokol`, label: "Noční protokol", icon: Moon, match: (p) => p.endsWith("/protokol"), nurse: true },
  { href: (id) => `/pacienti/${id}/objednavka`, label: "Pomůcky", icon: Package, match: (p) => p.endsWith("/objednavka"), nurse: true },
  { href: (id) => `/pacienti/${id}/epoukaz`, label: "ePoukaz", icon: ReceiptText, match: (p) => p.endsWith("/epoukaz"), nurse: true },
];

export function PatientNav({ patientId }: { patientId: string }) {
  const path = usePathname() ?? "";
  const [role, setRole] = useState<string | null>(null);
  const [who, setWho] = useState<{ name?: string | null; display: string } | null>(null);
  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((m) => setRole(m?.role ?? null)).catch(() => setRole(null));
  }, []);
  useEffect(() => {
    let alive = true;
    api<{ name?: string | null; display: string }>(`/patients/${patientId}`).then((p) => { if (alive) setWho(p); }).catch(() => undefined);
    return () => { alive = false; };
  }, [patientId]);
  const items = ITEMS.filter((i) => role !== "nurse" || i.nurse);
  return (
    <nav aria-label="Menu pacienta" data-testid="patient-nav"
      className="sticky top-0 z-20 -mx-1 flex gap-x-5 overflow-x-auto border-b border-line bg-[var(--canvas)]/95 px-1 backdrop-blur lg:top-5 lg:mx-0 lg:flex-col lg:gap-0 lg:overflow-visible lg:border-b-0 lg:border-l lg:bg-transparent lg:px-0 lg:backdrop-blur-none">
      {who && (
        <span className="hidden min-w-0 truncate pb-2 pl-4 text-[0.95rem] font-bold text-foreground lg:block" title={who.display}>
          {who.name ?? who.display}
          <span className="block truncate text-[0.82rem] font-normal text-muted">{who.display}</span>
        </span>
      )}
      {items.map((i) => {
        const active = i.match(path, patientId);
        const Icon = i.icon;
        return (
          <Link key={i.label} href={i.href(patientId)} aria-current={active ? "page" : undefined}
            className={`-mb-px inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap border-b-2 text-[0.92rem] transition-colors lg:-ml-px lg:mb-0 lg:min-h-10 lg:border-b-0 lg:border-l-2 lg:pl-4 ${active ? "border-primary font-semibold text-foreground" : "border-transparent text-muted hover:border-line hover:text-foreground"}`}>
            <Icon aria-hidden="true" className="size-[18px] shrink-0" />{i.label}
          </Link>
        );
      })}
    </nav>
  );
}
