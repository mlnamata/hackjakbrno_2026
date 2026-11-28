import { Suspense } from "react";
import { OrderForm } from "./form";

async function Inner({ params }: PageProps<"/pacienti/[id]/objednavka">) {
  const { id } = await params;
  return <OrderForm patientId={id} />;
}

export default function Page(props: PageProps<"/pacienti/[id]/objednavka">) {
  return (
    <Suspense fallback={<p className="text-muted">Načítám…</p>}>
      <Inner {...props} />
    </Suspense>
  );
}
