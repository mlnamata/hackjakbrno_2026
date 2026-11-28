import { Suspense } from "react";
import { PatientFolder } from "./folder";

async function Inner({ params }: PageProps<"/pacienti/[id]/slozka">) {
  const { id } = await params;
  return <PatientFolder patientId={id} />;
}

export default function Page(props: PageProps<"/pacienti/[id]/slozka">) {
  return (
    <Suspense fallback={<div className="text-muted">Načítám složku…</div>}>
      <Inner {...props} />
    </Suspense>
  );
}
