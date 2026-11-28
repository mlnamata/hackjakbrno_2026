import { Suspense } from "react";
import { MySettings } from "./view";

async function Inner({ params }: PageProps<"/pacient/[token]/nastaveni">) {
  const { token } = await params;
  return <MySettings token={token} />;
}

export default function Page(props: PageProps<"/pacient/[token]/nastaveni">) {
  return (
    <Suspense fallback={<main className="mx-auto max-w-md p-8 text-xl text-muted">Načítám…</main>}>
      <Inner {...props} />
    </Suspense>
  );
}
