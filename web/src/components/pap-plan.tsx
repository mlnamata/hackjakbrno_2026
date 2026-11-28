// Plán kontrol na PAP (backend domain/sleep.py pap_visit_plan): po 3 měsících, po roce, po 2 letech, dál ročně.
// Na roční kontrole se předepisuje hadice, filtr a maska, na kontrole po 2 letech navíc zvlhčovač.
import Link from "next/link";
import { Card, Pill } from "@/components/ui";
import { czDate } from "@/lib/api";

export type PlanVisit = { due: string; months: number; label: string; items: string[]; status: "done" | "missed" | "next" | "planned" };

const ITEM: Record<string, string> = { hadice: "hadice", filtry: "filtr", maska: "maska", zvlhcovac: "zvlhčovač" };
const STATUS: Record<PlanVisit["status"], [string, "ok" | "bad" | "info" | "neutral"]> = {
  done: ["proběhla", "ok"], missed: ["neproběhla", "bad"], next: ["další", "info"], planned: ["plánovaná", "neutral"],
};

export function PapPlanCard({ patientId, plan }: { patientId: string; plan: PlanVisit[] }) {
  return (
    <Card title="Plán kontrol na PAP" description="Po 3 měsících užívání, po roce a po 2 letech od zahájení. Na roční kontrole hadice, filtr a maska, po 2 letech navíc zvlhčovač.">
      <ol className="divide-y divide-line" data-testid="pap-plan">
        {plan.map((v) => (
          <li key={v.due} className={`grid gap-x-4 gap-y-1 py-2.5 sm:grid-cols-[9rem_8rem_1fr] ${v.status === "next" ? "font-semibold" : ""}`}>
            <span>{v.label}</span>
            <span className="flex items-center gap-2 tabular-nums">{czDate(v.due)} <Pill tone={STATUS[v.status][1]}>{STATUS[v.status][0]}</Pill></span>
            <span className="flex flex-wrap gap-x-3 gap-y-1 font-normal">
              {v.items.length === 0 ? <span className="text-muted">kontrola používání přístroje</span>
                : v.status === "next" ? v.items.map((i) => (
                  <Link key={i} href={`/pacienti/${patientId}/epoukaz?novy=${i}`} className="font-semibold text-primary hover:underline" title="Vystavit předvyplněný poukaz">{ITEM[i] ?? i}</Link>))
                : <span>{v.items.map((i) => ITEM[i] ?? i).join(", ")}</span>}
            </span>
          </li>
        ))}
      </ol>
    </Card>
  );
}
