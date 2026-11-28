import { Suspense } from "react";
import { StudyView } from "./view";

async function Inner({ params }: PageProps<"/pacienti/[id]/vysetreni/[rid]">) {
  const { id, rid } = await params;
  return <StudyView patientId={id} studyId={rid} />;
}

export default function Page(props: PageProps<"/pacienti/[id]/vysetreni/[rid]">) {
  return <Suspense fallback={<div className="text-muted">Načítám…</div>}><Inner {...props} /></Suspense>;
}
