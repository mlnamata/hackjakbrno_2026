import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: { default: "Cukr", template: "%s · Cukr · ClinicFlow" } };

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
