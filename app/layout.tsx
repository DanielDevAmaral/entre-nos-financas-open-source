import type { Metadata, Viewport } from "next";
import { DM_Sans, Space_Grotesk } from "next/font/google";
import "./globals.css";
import "./family.css";
import "./ds/ds-extra.css";
import "./future/future.css";

/** Fontes do design system. DM Sans no texto, Space Grotesk nos números.
 *  Expostas como CSS vars (--family-font-sans / --family-font-numeric) e lidas
 *  pelo family.css; next/font evita FOUT e hospeda localmente (sem @import). */
const dmSans = DM_Sans({
  subsets: ["latin"],
  display: "swap",
  variable: "--family-font-sans",
});
const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  display: "swap",
  variable: "--family-font-numeric",
});
export const metadata: Metadata = {
  title: "Entre Nós · Finanças da família",
  description: "Nosso planejamento, nossas contas e nossos planos.",
  applicationName: "Entre Nós",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "Entre Nós" },
  icons: {
    icon: [
      { url: "/icons/icon-192-v3.png", type: "image/png", sizes: "192x192" },
    ],
    apple: [
      {
        url: "/icons/apple-touch-icon-v3.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f4ef" },
    { media: "(prefers-color-scheme: dark)", color: "#181a18" },
  ],
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    // suppressHydrationWarning: ferramentas do navegador (live view, zoom de
    // texto, extensões) injetam atributos em <html>/<body> antes do React
    // carregar. Só ignora atributos destas duas tags, não o conteúdo.
    <html
      lang="pt-BR"
      className={`${dmSans.variable} ${spaceGrotesk.variable}`}
      suppressHydrationWarning
    >
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
