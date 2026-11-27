import { Suspense } from "react";
import { Tablet } from "@/components/tablet";

async function Inner({ params }: PageProps<"/dotaznik/[token]">) {
  const { token } = await params;
  return <Tablet token={token} />;
}

export default function Page(props: PageProps<"/dotaznik/[token]">) {
  return (
    <Suspense fallback={<main className="p-9 text-xl text-[#4B6468]">Načítám…</main>}>
      <Inner {...props} />
    </Suspense>
  );
}
