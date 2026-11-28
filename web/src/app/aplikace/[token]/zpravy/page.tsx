import { Suspense } from "react";
import { MyMessages } from "./view";

async function Inner({ params }: PageProps<"/aplikace/[token]/zpravy">) {
  const { token } = await params;
  return <MyMessages token={token} />;
}

export default function Page(props: PageProps<"/aplikace/[token]/zpravy">) {
  return (
    <Suspense fallback={<main className="mx-auto max-w-md p-8 text-xl text-muted">Načítám…</main>}>
      <Inner {...props} />
    </Suspense>
  );
}
