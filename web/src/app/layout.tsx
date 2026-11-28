import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SomnoFlow – Digitální spánkové centrum",
  description: "Jeden datový tok pro spánkovou medicínu (Hack jak Brno 2026, výzva 3)",
  applicationName: "SomnoFlow",
  // iPad: po „Přidat na plochu“ běží na celou obrazovku bez lišty Safari
  appleWebApp: { capable: true, title: "SomnoFlow", statusBarStyle: "default" },
  icons: { icon: "/icon.svg", apple: "/apple-touch-icon.png" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover", // využije celou plochu iPadu, okraje řeší safe-area v CSS
  themeColor: "#1e3a5f",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="cs" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
