import { Suspense } from "react";
import { ProtocolForm } from "./form";

async function Inner({ params }: PageProps<"/pacienti/[id]/protokol">) {
  const { id } = await params;
  return <ProtocolForm patientId={id} />;
}

export default function Page(props: PageProps<"/pacienti/[id]/protokol">) {
  return (
    <Suspense fallback={<p className="text-muted">Načítám…</p>}>
      <Inner {...props} />
    </Suspense>
  );
}
