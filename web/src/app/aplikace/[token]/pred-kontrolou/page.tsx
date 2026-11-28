import { Suspense } from "react";
import { PrecheckForm } from "./form";

async function Inner({ params }: PageProps<"/aplikace/[token]/pred-kontrolou">) {
  const { token } = await params;
  return <PrecheckForm token={token} />;
}

export default function Page(props: PageProps<"/aplikace/[token]/pred-kontrolou">) {
  return (
    <Suspense fallback={<main className="mx-auto max-w-md p-8 text-xl text-muted">Načítám…</main>}>
      <Inner {...props} />
    </Suspense>
  );
}
