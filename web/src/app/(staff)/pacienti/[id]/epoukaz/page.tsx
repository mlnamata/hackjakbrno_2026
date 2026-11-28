import { Suspense } from "react";
import { EpoukazModule } from "@/components/epoukaz-editor";
import { Loading } from "@/components/ui";

async function Inner({ params }: PageProps<"/pacienti/[id]/epoukaz">) {
  const { id } = await params;
  return <EpoukazModule patientId={id} />;
}

export default function Page(props: PageProps<"/pacienti/[id]/epoukaz">) {
  return (
    <Suspense fallback={<Loading />}>
      <Inner {...props} />
    </Suspense>
  );
}
