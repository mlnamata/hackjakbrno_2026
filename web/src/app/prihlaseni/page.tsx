// Přihlášení (docs/27): přepínač účelu Spánek / Cukr, rychlý vstup Lékař / Sestra / Pacient bez hesla a jméno s heslem.
// Tablet: menu profilu. Poslední volbu účelu si pamatuje cookie (předvyplní se bez probliknutí).
import { Suspense } from "react";
import { cookies } from "next/headers";
import { ThemeToggle } from "@/components/theme-toggle";
import { Brand } from "@/components/logo";
import { PURPOSE_COOKIE, parsePurpose } from "@/lib/purpose";
import { LoginForm } from "./login-form";

async function LoginWithPurpose() {
  const saved = (await cookies()).get(PURPOSE_COOKIE)?.value;
  return <LoginForm initialPurpose={parsePurpose(saved)} />;
}

/** Motiv nočního pásu (docs/24 §3.4) jako ilustrace: 30 nocí, většina s přístrojem. Pevný vzor, žádná data. */
const NIGHTS = "FFFFSFFFFFFNFFFFSFFFFFFFFFSFFF";

/** Levý panel „noční modř“ (docs/24 §9): značka a jedna věta, jen na širokém displeji. */
function BrandPanel() {
  return (
    <section aria-hidden="true" className="dark sidebar-night relative hidden flex-col justify-between overflow-hidden p-12 lg:flex">
      <Brand sub="Spánková ambulance" />
      <div className="max-w-md">
        <p className="text-[2rem] font-bold leading-tight tracking-[-0.02em] text-foreground">Kdo dnes potřebuje pozornost, vidíte na první pohled.</p>
        <p className="mt-4 text-[1.05rem] text-muted">Dotazník, data z přístroje a zpráva do nemocničního systému v jednom toku.</p>
        <div className="mt-10 flex items-end gap-[5px]">
          {[...NIGHTS].map((c, i) => (
            <span key={i} className="w-[10px] rounded-[2px]"
              style={{ height: c === "F" ? 28 : c === "S" ? 18 : 8, background: c === "F" ? "#7ea2ff" : c === "S" ? "#3b5a9e" : "#22355a" }} />
          ))}
        </div>
        <p className="mt-3 text-[0.85rem] text-muted">30 nocí s přístrojem, jedno políčko je jedna noc</p>
      </div>
      <p className="text-[0.85rem] text-muted">Syntetická data pro předvedení. Žádné skutečné údaje pacientů.</p>
    </section>
  );
}

export default function LoginPage() {
  return (
    <main className="grid min-h-dvh bg-surface text-foreground lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <BrandPanel />
      <div className="relative flex items-center justify-center p-5">
        <ThemeToggle className="absolute right-4 top-4" />
        <div className="w-full max-w-md rounded-[var(--radius-card)] border border-line bg-white p-8 shadow-[var(--shadow-card)]">
          <Brand />
          <h1 className="mt-6 text-[1.6rem] font-bold tracking-[-0.01em]">Přihlášení</h1>
          <Suspense fallback={<p className="mt-1 text-muted">Načítám…</p>}>
            <LoginWithPurpose />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
