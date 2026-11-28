import { Suspense } from "react";
import { StudyList } from "./list";

async function Inner({ params }: PageProps<"/pacienti/[id]/vysetreni">) {
  const { id } = await params;
  return <StudyList patientId={id} />;
}

export default function Page(props: PageProps<"/pacienti/[id]/vysetreni">) {
  return <Suspense fallback={<div className="text-muted">Načítám…</div>}><Inner {...props} /></Suspense>;
}
