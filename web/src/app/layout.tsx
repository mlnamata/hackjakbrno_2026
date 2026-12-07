import type { Metadata, Viewport } from "next";
// Atkinson Hyperlegible: písmo pro čtenáře se slabším zrakem, rozliší I/l/1 a 0/O (pseudonymy, hodnoty). docs/24 §3.1
import "@fontsource-variable/atkinson-hyperlegible-next";
import "@fontsource-variable/atkinson-hyperlegible-mono";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "ClinicFlow – Digitální spánkové centrum", template: "%s · ClinicFlow" },
  description: "Jeden datový tok pro spánkovou medicínu (Hack jak Brno 2026, výzva 3)",
  applicationName: "ClinicFlow",
  // iPad: po „Přidat na plochu“ běží na celou obrazovku bez lišty Safari
  appleWebApp: { capable: true, title: "ClinicFlow", statusBarStyle: "default" },
  icons: { icon: [{ url: "/favicon.svg?v=3", type: "image/svg+xml" }], apple: "/apple-touch-icon.png" }, // favicon.svg = zjednodušená značka čitelná v 16 px
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover", // využije celou plochu iPadu, okraje řeší safe-area v CSS
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#111a2a" },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="cs" className="h-full antialiased" suppressHydrationWarning>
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
