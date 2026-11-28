import { Suspense } from "react";
import { MyAids } from "./view";

async function Inner({ params }: PageProps<"/aplikace/[token]/pomucky">) {
  const { token } = await params;
  return <MyAids token={token} />;
}

export default function Page(props: PageProps<"/aplikace/[token]/pomucky">) {
  return (
    <Suspense fallback={<main className="mx-auto max-w-md p-8 text-xl text-muted">Načítám…</main>}>
      <Inner {...props} />
    </Suspense>
  );
}
