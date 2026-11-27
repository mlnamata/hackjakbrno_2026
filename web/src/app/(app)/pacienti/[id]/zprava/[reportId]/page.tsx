import { Suspense } from "react";
import { ReportEditor } from "./editor";

async function Inner({ params }: PageProps<"/pacienti/[id]/zprava/[reportId]">) {
  const { id, reportId } = await params;
  return <ReportEditor patientId={id} reportId={reportId} />;
}

export default function Page(props: PageProps<"/pacienti/[id]/zprava/[reportId]">) {
  return (
    <Suspense fallback={<main className="p-9 text-[#4B6468]">Načítám zprávu…</main>}>
      <Inner {...props} />
    </Suspense>
  );
}
