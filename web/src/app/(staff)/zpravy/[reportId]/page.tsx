import { Suspense } from "react";
import { ReportEditor } from "./editor";

async function Inner({ params }: PageProps<"/zpravy/[reportId]">) {
  const { reportId } = await params;
  return <ReportEditor reportId={reportId} />;
}

export default function Page(props: PageProps<"/zpravy/[reportId]">) {
  return (
    <Suspense fallback={<div className="text-muted">Načítám zprávu…</div>}>
      <Inner {...props} />
    </Suspense>
  );
}
