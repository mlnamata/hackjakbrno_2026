import { Suspense, type ReactNode } from "react";
import { PatientNav } from "./patient-nav";

// Menu pacienta (#92): na každé stránce pacienta stejná navigace přes všechny jeho části.
// params se čtou až uvnitř Suspense (cache components: layout nesmí blokovat prerender).
async function Nav({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PatientNav patientId={id} />;
}

export default function PatientLayout({ children, params }: { children: ReactNode; params: Promise<{ id: string }> }) {
  return (
    <div className="space-y-5">
      <Suspense fallback={<div className="h-12" />}><Nav params={params} /></Suspense>
      {children}
    </div>
  );
}
