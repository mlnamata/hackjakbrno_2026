import type { Metadata } from "next";

export const metadata: Metadata = { manifest: "/pacient/manifest.webmanifest", appleWebApp: { capable: true, title: "SomnoFlow" } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
