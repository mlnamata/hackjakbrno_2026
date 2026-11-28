import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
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
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="cs" className={`${GeistSans.variable} ${GeistMono.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        {/* téma před vykreslením, aby neprobliklo; pacientský tablet a aplikace zůstávají vždy světlé */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem('sf-theme')||'light';var lock=/^\\/(dotaznik|aplikace)(\\/|$)/.test(location.pathname);var d=!lock&&(t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches));document.documentElement.classList.toggle('dark',d)}catch(e){}`,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
