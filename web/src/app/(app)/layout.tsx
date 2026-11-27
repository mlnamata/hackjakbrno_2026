import Link from "next/link";

const NAV = [
  { href: "/dashboard", label: "Přehled" },
  { href: "/pacienti", label: "Pacienti" },
  { href: "/import", label: "Import" },
  { href: "/integrace", label: "Integrace NIS" },
  { href: "/vyzkum", label: "Výzkum" },
];

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-[#F2F6F6] text-[#10282B] md:flex-row">
      <nav
        aria-label="Hlavní navigace"
        className="flex shrink-0 flex-col gap-4 bg-[#0B3A40] p-4 text-[#E3F1F2] md:w-56 md:gap-7 md:p-6"
      >
        <span className="px-2 text-xl font-bold tracking-tight">SomnoFlow</span>
        <ul className="flex flex-wrap gap-1 md:flex-col">
          {NAV.map((n, i) => (
            <li key={n.href}>
              <Link
                href={n.href}
                aria-current={i === 0 ? "page" : undefined}
                className={`block rounded-lg px-3 py-2.5 text-[15px] font-medium ${
                  i === 0 ? "bg-[#14565E] text-white" : "text-[#B9D6D9] hover:bg-[#0F4A51]"
                }`}
              >
                {n.label}
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-auto hidden rounded-xl bg-[#0F4A51] p-3 text-[13px] leading-snug text-[#CFE6E8] md:block">
          Demo prostředí. Zobrazena jsou jen syntetická data a pseudonymy.
        </p>
      </nav>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
