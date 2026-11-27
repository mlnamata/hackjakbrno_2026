import { Suspense } from "react";
import { Nav } from "@/components/nav";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-[#F2F6F6] text-[#10282B] md:flex-row">
      <nav
        aria-label="Hlavní navigace"
        className="flex shrink-0 flex-col gap-4 bg-[#0B3A40] p-4 text-[#E3F1F2] md:w-56 md:gap-7 md:p-6"
      >
        <span className="px-2 text-xl font-bold tracking-tight">SomnoFlow</span>
        <Suspense fallback={<div className="h-40" />}>
          <Nav />
        </Suspense>
        <form action="/api/auth/logout" method="post" className="mt-auto">
          <button type="submit" className="w-full rounded-lg px-3 py-2.5 text-left text-[15px] font-medium text-[#B9D6D9] hover:bg-[#0F4A51]">Odhlásit</button>
        </form>
        <p className="hidden rounded-xl bg-[#0F4A51] p-3 text-[13px] leading-snug text-[#CFE6E8] md:block">
          Demo prostředí. Zobrazena jsou jen syntetická data a pseudonymy.
        </p>
      </nav>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
