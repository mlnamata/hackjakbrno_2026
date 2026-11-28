import { Suspense } from "react";
import { Tablet } from "@/components/tablet";

// Bez tokenu = demo relace pro porotu (backend token „demo“ nikdy nevyprší).
export default function Dotaznik() {
  return (
    <Suspense fallback={null}>
      <Tablet token="demo" />
    </Suspense>
  );
}
