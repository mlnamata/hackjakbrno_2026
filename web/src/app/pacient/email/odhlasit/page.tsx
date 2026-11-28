"use client";

// Veřejný odkaz z e-mailu (docs/28 §F3), bez přihlášení.
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Brand } from "@/components/logo";

function Inner() {
  const k = useSearchParams().get("k") ?? "";
  const [state, setState] = useState<"busy" | "ok" | "bad">("busy");
  useEffect(() => {
    fetch(`/api/v1/email/unsubscribe?k=${encodeURIComponent(k)}`, { cache: "no-store" })
      .then((r) => setState(r.ok ? "ok" : "bad")).catch(() => setState("bad"));
  }, [k]);
  return (
    <p role="status" data-testid="email-link-state" className="text-xl">
      {state === "busy" ? "Ověřuji…" : state === "ok" ? "Upozornění e-mailem jsme vypnuli." : "Odkaz není platný."}
    </p>
  );
}

export default function Page() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 bg-surface px-4 pt-12 text-foreground">
      <Brand sub="Spánková ambulance" />
      <h1 className="text-3xl font-bold">Odhlášení upozornění</h1>
      <Suspense fallback={<p className="text-xl">Ověřuji…</p>}><Inner /></Suspense>
    </main>
  );
}
