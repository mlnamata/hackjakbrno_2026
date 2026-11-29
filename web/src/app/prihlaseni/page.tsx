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

export default function LoginPage() {
  return (
    <main className="relative flex min-h-dvh items-center justify-center bg-surface p-5 text-foreground">
      <ThemeToggle className="absolute right-4 top-4" />
      <div className="w-full max-w-md rounded-[var(--radius-card)] border border-line bg-white p-8">
        <Brand />
        <h1 className="mt-6 text-[1.6rem] font-bold">Přihlášení</h1>
        <Suspense fallback={<p className="mt-1 text-muted">Načítám…</p>}>
          <LoginWithPurpose />
        </Suspense>
      </div>
    </main>
  );
}
