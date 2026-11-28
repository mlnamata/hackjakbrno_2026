// Přihlášení personálu demo heslem (docs/04 §6). Tablet a pacienti se sem nedostanou, mají odkaz s tokenem.
import { Suspense } from "react";
import { ThemeToggle } from "@/components/theme-toggle";
import { LoginForm } from "./login-form";

export default function LoginPage() {
  return (
    <main className="relative flex min-h-screen items-center justify-center bg-surface p-5 text-foreground">
      <ThemeToggle className="absolute right-4 top-4" />
      <div className="w-full max-w-md rounded-lg border border-line bg-white p-8 shadow-sm">
        <p className="text-sm font-semibold uppercase tracking-wide text-primary">Hack jak Brno 2026 · výzva 3</p>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight">SomnoFlow</h1>
        <p className="mt-2 text-muted">Digitální spánkové centrum. Jeden datový tok od dotazníku po zprávu do NIS.</p>
        <Suspense fallback={null}>
          <LoginForm />
        </Suspense>
        <p className="mt-6 text-sm text-muted">Demo prostředí se syntetickými daty. Pacienti vyplňují dotazník přes odkaz nebo QR kód od sestry.</p>
      </div>
    </main>
  );
}
