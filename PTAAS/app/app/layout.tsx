import type { Metadata, Viewport } from "next";
import { cookies, headers } from "next/headers";
import { IBM_Plex_Sans, JetBrains_Mono } from "next/font/google";
import { HashScroll } from "@/components/site/hash-scroll";
import { ThemeProvider, type Theme } from "@/components/ui/theme";
import { OG_BASE, publicBaseUrl } from "@/lib/site";
import "./globals.css";

const jetbrains = JetBrains_Mono({
  subsets: ["latin", "latin-ext"],
  variable: "--font-jetbrains",
  display: "swap",
});

const plex = IBM_Plex_Sans({
  subsets: ["latin", "latin-ext"],
  variable: "--font-plex",
  display: "swap",
});

const TITLE = "Pentest para Sites e APIs com Prova de Cada Falha · Profanus";
const DESCRIPTION =
  "Teste de intrusão (pentest) e análise de vulnerabilidades para sites e APIs no Brasil. Relatório de pentest com evidência e hash. A partir de R$ 99/mês.";

export const metadata: Metadata = {
  metadataBase: publicBaseUrl(),
  title: {
    default: TITLE,
    template: "%s · Profanus",
  },
  description: DESCRIPTION,
  applicationName: "Profanus",
  category: "technology",
  authors: [{ name: "Profanus" }],
  creator: "Profanus",
  // Sem canonical nem og:url aqui: herdados, apontariam toda página sem os seus para "/".
  openGraph: { ...OG_BASE, title: TITLE, description: DESCRIPTION },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
    images: ["/og.png?v=2"],
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  colorScheme: "dark light",
  themeColor: "#0a0909",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Forces dynamic rendering so Next.js attaches the per-request CSP nonce from middleware headers
  await headers();
  const theme: Theme =
    (await cookies()).get("pf-theme")?.value === "light" ? "light" : "dark";
  return (
    <html
      lang="pt-BR"
      data-theme={theme}
      className={`${theme === "light" ? "theme-light" : ""} ${jetbrains.variable} ${plex.variable}`}
    >
      <body className="min-h-dvh bg-ink font-sans text-text antialiased">
        <HashScroll />
        <ThemeProvider initialTheme={theme}>{children}</ThemeProvider>
      </body>
    </html>
  );
}
