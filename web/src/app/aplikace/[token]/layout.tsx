import type { Metadata } from "next";

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  return { manifest: `/aplikace/${encodeURIComponent(token)}/manifest.webmanifest` };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
