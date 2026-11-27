import { Suspense } from "react";
import { PatientApp } from "./app";

async function Inner({ params }: PageProps<"/aplikace/[token]">) {
  const { token } = await params;
  return <PatientApp token={token} />;
}

export default function Page(props: PageProps<"/aplikace/[token]">) {
  return (
    <Suspense fallback={<main className="p-8 text-xl text-[#4B6468]">Načítám…</main>}>
      <Inner {...props} />
    </Suspense>
  );
}
