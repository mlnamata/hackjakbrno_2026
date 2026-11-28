import { Suspense } from "react";
import { TabletMode } from "./tablet-mode";

// Režim tablet: tablet se pojmenuje a čeká, personál mu v Dotazníku pošle pacienta jedním klikem.
export default function TabletPage() {
  return (
    <Suspense fallback={null}>
      <TabletMode />
    </Suspense>
  );
}
