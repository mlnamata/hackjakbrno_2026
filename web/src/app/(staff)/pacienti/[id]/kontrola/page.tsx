import { Suspense } from "react";
import { Loading } from "@/components/ui";
import { VisitChecklist } from "./checklist";

export const metadata = { title: "Kontrolní list před návštěvou" };

async function Inner({ params }: PageProps<"/pacienti/[id]/kontrola">) {
  const { id } = await params;
  return <VisitChecklist patientId={id} />;
}

export default function Page(props: PageProps<"/pacienti/[id]/kontrola">) {
  return (
    <Suspense fallback={<Loading />}>
      <Inner {...props} />
    </Suspense>
  );
}
