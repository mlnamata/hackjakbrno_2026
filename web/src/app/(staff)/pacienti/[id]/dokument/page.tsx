import { Suspense } from "react";
import { DocumentBuilder } from "./builder";

async function Inner({ params }: PageProps<"/pacienti/[id]/dokument">) {
  const { id } = await params;
  return <DocumentBuilder patientId={id} />;
}

export default function Page(props: PageProps<"/pacienti/[id]/dokument">) {
  return (
    <Suspense fallback={<div className="text-muted">Načítám…</div>}>
      <Inner {...props} />
    </Suspense>
  );
}
