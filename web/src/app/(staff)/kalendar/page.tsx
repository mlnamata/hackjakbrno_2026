import { Suspense } from "react";
import { Loading } from "@/components/ui";
import { Calendar } from "./calendar";

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <Calendar />
    </Suspense>
  );
}
