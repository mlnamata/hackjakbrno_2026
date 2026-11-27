"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV = [
  { href: "/dashboard", label: "Přehled" },
  { href: "/pacienti", label: "Pacienti" },
  { href: "/import", label: "Import" },
  { href: "/kiosk", label: "QR kiosk" },
  { href: "/integrace", label: "Integrace NIS" },
  { href: "/vyzkum", label: "Výzkum" },
];

export function Nav() {
  const path = usePathname();
  return (
    <ul className="flex flex-wrap gap-1 md:flex-col">
      {NAV.map((n) => {
        const active = path === n.href || path.startsWith(`${n.href}/`);
        return (
          <li key={n.href}>
            <Link
              href={n.href}
              aria-current={active ? "page" : undefined}
              className={`block rounded-lg px-3 py-2.5 text-[15px] font-medium ${
                active ? "bg-[#14565E] text-white" : "text-[#B9D6D9] hover:bg-[#0F4A51]"
              }`}
            >
              {n.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
