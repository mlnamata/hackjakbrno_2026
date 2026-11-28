import { Suspense } from "react";
import { MyNotes } from "./view";

async function Inner({ params }: PageProps<"/pacient/[token]/poznamky">) {
  const { token } = await params;
  return <MyNotes token={token} />;
}

export default function Page(props: PageProps<"/pacient/[token]/poznamky">) {
  return (
    <Suspense fallback={<main className="mx-auto max-w-md p-8 text-xl text-muted">Načítám…</main>}>
      <Inner {...props} />
    </Suspense>
  );
}
