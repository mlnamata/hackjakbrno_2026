"use client";

// Menu pacienta: přehled, složka, zprávy, dokumenty, kontrola, protokol, pomůcky, ePoukaz. Sestra vidí jen to, co smí.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Activity, ClipboardCheck, FilePenLine, FolderOpen, LayoutGrid, MessagesSquare, Moon, Package, ReceiptText, type LucideIcon } from "lucide-react";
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
      className="sticky top-0 z-20 -mx-4 -mt-6 flex items-center overflow-x-auto lg:-mt-9 gap-x-1 border-b border-line bg-surface/90 px-4 backdrop-blur lg:-mx-10 lg:px-10">
      {who && (
        <span className="mr-3 hidden min-w-0 max-w-64 shrink-0 truncate border-r border-line pr-4 text-[0.92rem] font-bold text-foreground md:inline" title={who.display}>
          {who.name ?? who.display}
        </span>
      )}
      {items.map((i) => {
        const active = i.match(path, patientId);
        const Icon = i.icon;
        return (
          <Link key={i.label} href={i.href(patientId)} aria-current={active ? "page" : undefined}
            className={`relative inline-flex min-h-12 shrink-0 items-center gap-1.5 whitespace-nowrap px-3 text-[0.92rem] font-semibold transition-colors after:absolute after:inset-x-2 after:bottom-0 after:h-[2px] after:rounded-full ${active ? "text-primary after:bg-primary" : "text-muted after:bg-transparent hover:text-foreground"}`}>
            <Icon aria-hidden="true" className="size-4" />{i.label}
          </Link>
        );
      })}
    </nav>
  );
}
