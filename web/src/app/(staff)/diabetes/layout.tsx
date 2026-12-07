import type { Metadata } from "next";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { SUGAR_ENABLED } from "@/lib/purpose";

export const metadata: Metadata = { title: { default: "Cukr", template: "%s · Cukr · ClinicFlow" } };

export default function Layout({ children }: { children: ReactNode }) {
  if (!SUGAR_ENABLED) notFound(); // modul Cukr je zatím skrytý (lib/purpose.ts)
  return children;
}
