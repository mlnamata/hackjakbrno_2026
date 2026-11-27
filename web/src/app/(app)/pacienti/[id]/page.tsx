import { Suspense } from "react";
import { PatientDetail } from "./detail";

async function Inner({ params }: PageProps<"/pacienti/[id]">) {
  const { id } = await params;
  return <PatientDetail id={id} />;
}

export default function Page(props: PageProps<"/pacienti/[id]">) {
  return (
    <Suspense fallback={<main className="p-9 text-[#4B6468]">Načítám pacienta…</main>}>
      <Inner {...props} />
    </Suspense>
  );
}
