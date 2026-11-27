// Úvod: přihlášení personálu demo heslem (docs/04 §6). Tablet a pacienti se sem nedostanou, mají odkaz s tokenem.
import { Suspense } from "react";
import { LoginForm } from "./login-form";

export default function Home() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F2F6F6] p-5 text-[#10282B]">
      <div className="w-full max-w-md rounded-2xl border border-[#DCE7E8] bg-white p-8 shadow-sm">
        <p className="text-sm font-semibold uppercase tracking-wide text-[#0A5B63]">Hack jak Brno 2026 · výzva 3</p>
        <h1 className="mt-2 text-4xl font-bold tracking-tight">SomnoFlow</h1>
        <p className="mt-2 text-[15px] text-[#4B6468]">Digitální spánkové centrum. Jeden datový tok od dotazníku po zprávu do NIS.</p>
        <Suspense fallback={null}>
          <LoginForm />
        </Suspense>
        <p className="mt-6 text-xs text-[#4B6468]">Demo prostředí se syntetickými daty. Pacienti vyplňují dotazník přes odkaz nebo QR kód od sestry.</p>
      </div>
    </main>
  );
}
