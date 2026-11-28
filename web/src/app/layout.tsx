import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SomnoFlow – Digitální spánkové centrum",
  description: "Jeden datový tok pro spánkovou medicínu (Hack jak Brno 2026, výzva 3)",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="cs" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
