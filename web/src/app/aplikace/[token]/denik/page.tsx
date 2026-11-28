import { Suspense } from "react";
import { MyDiary } from "./view";

async function Inner({ params }: PageProps<"/aplikace/[token]/denik">) {
  const { token } = await params;
  return <MyDiary token={token} />;
}

export default function Page(props: PageProps<"/aplikace/[token]/denik">) {
  return (
    <Suspense fallback={<main className="mx-auto max-w-md p-8 text-xl text-muted">Načítám…</main>}>
      <Inner {...props} />
    </Suspense>
  );
}
