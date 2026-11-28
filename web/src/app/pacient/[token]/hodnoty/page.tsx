import { Suspense } from "react";
import { MyValues } from "./view";

async function Inner({ params }: PageProps<"/pacient/[token]/hodnoty">) {
  const { token } = await params;
  return <MyValues token={token} />;
}

export default function Page(props: PageProps<"/pacient/[token]/hodnoty">) {
  return (
    <Suspense fallback={<main className="mx-auto max-w-md p-8 text-xl text-muted">Načítám…</main>}>
      <Inner {...props} />
    </Suspense>
  );
}
