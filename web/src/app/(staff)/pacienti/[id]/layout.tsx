import { Suspense, type ReactNode } from "react";
import { PatientNav } from "./patient-nav";

// Menu pacienta (#92): na každé stránce pacienta stejná navigace přes všechny jeho části.
// Na širokém displeji je to sloupec vpravo, na mobilu vodorovný pruh nahoře.
// params se čtou až uvnitř Suspense (cache components: layout nesmí blokovat prerender).
async function Nav({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PatientNav patientId={id} />;
}

export default function PatientLayout({ children, params }: { children: ReactNode; params: Promise<{ id: string }> }) {
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_13.5rem] lg:gap-8">
      <aside className="lg:col-start-2 lg:row-start-1">
        <Suspense fallback={<div className="h-12" />}><Nav params={params} /></Suspense>
      </aside>
      <div className="min-w-0 space-y-5 lg:col-start-1 lg:row-start-1">{children}</div>
    </div>
  );
}
