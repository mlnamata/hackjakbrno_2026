import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AidsTabs } from "@/components/aids-tabs";

export const metadata: Metadata = { title: "Pomůcky" };

export default function Layout({ children }: { children: ReactNode }) {
  return <><AidsTabs />{children}</>;
}
