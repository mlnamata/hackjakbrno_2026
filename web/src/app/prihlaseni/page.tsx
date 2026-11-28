// Přihlášení personálu demo heslem (docs/04 §6). Tablet a pacienti se sem nedostanou, mají odkaz s tokenem.
import { Suspense } from "react";
import { ThemeToggle } from "@/components/theme-toggle";
import { Brand } from "@/components/logo";
import { LoginForm } from "./login-form";

export default function LoginPage() {
  return (
    <main className="relative flex min-h-dvh items-center justify-center bg-surface p-5 text-foreground">
      <ThemeToggle className="absolute right-4 top-4" />
      <div className="w-full max-w-md rounded-[var(--radius-card)] border border-line bg-white p-8">
        <Brand sub="Spánkové centrum FN Brno" />
        <h1 className="mt-6 text-[1.6rem] font-bold">Přihlášení personálu</h1>
        <p className="mt-1 text-muted">Digitální spánkové centrum: jeden datový tok od dotazníku po zprávu do nemocničního systému.</p>
        <Suspense fallback={null}>
          <LoginForm />
        </Suspense>
      </div>
    </main>
  );
}
