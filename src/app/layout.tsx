import type { Metadata, Viewport } from "next";
import "@fontsource/barlow-condensed/600.css";
import "@fontsource/barlow-condensed/700.css";
import "@fontsource/barlow-condensed/800.css";
import "@fontsource-variable/manrope/index.css";
import "./globals.css";
import { PwaRegister } from "@/components/client/PwaRegister";

export const metadata: Metadata = {
  title: {
    default: "Pedale Bellariese Â· Ciclismo a Bellaria-Igea Marina",
    template: "%s Â· Pedale Bellariese",
  },
  description:
    "ASD Pedale Bellariese: uscite in gruppo, eventi, tesseramento e area soci. Sito e gestionale del club di Bellaria-Igea Marina.",
  applicationName: "Pedale Bellariese",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [{ url: "/favicon.png", type: "image/png" }],
    apple: [{ url: "/apple-touch-icon.png" }],
  },
  appleWebApp: {
    capable: true,
    title: "Pedale Bellariese",
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  themeColor: "#111a22",
  width: "device-width",
  initialScale: 1,
};

export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="it">
      <body>
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}

