"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Brand } from "@/components/logo";
import { useForceLight } from "@/components/theme-toggle";
import { rememberedAppToken } from "@/lib/patient-app";

export function AppEntry() {
  useForceLight();
  const router = useRouter();
  const out = useSearchParams().get("odhlaseno") === "1";
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const t = rememberedAppToken();
    if (t && !out) { router.replace(`/aplikace/${t}`); return; }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- úložiště je jen v prohlížeči
    setReady(true);
  }, [router, out]);
  if (!ready) return <main className="mx-auto max-w-md p-8 text-xl text-muted">Načítám…</main>;
  return (
    <div className="min-h-dvh bg-surface">
      <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-5 px-4 pb-6 pt-[max(1.5rem,env(safe-area-inset-top))] text-foreground">
        <Brand sub="Spánková ambulance" />
        <h1 className="mt-4 text-3xl font-bold leading-tight">Vaše terapie v mobilu</h1>
        {out && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-[17px] text-emerald-800">Z tohoto telefonu jste odhlášen(a).</p>}
        <p className="text-[17px] leading-snug text-muted">Uvidíte, jak používáte přístroj, své hodnoty, zprávy z ambulance a můžete požádat o nové pomůcky.</p>
        <Link href="/aplikace/nia" data-testid="app-nia" className="flex min-h-16 items-center justify-center rounded-xl bg-primary px-4 text-center text-[18px] font-semibold text-white">
          Přihlásit se přes Identitu občana
        </Link>
        <p className="text-[15px] text-muted">Nebo naskenujte QR kód, který vám dala sestra v ambulanci. Telefon si přihlášení zapamatuje.</p>
        <p className="mt-auto text-center text-xs text-muted">Aplikace nenahrazuje lékaře. Při potížích volejte ambulanci nebo linku 155.</p>
      </main>
    </div>
  );
}
