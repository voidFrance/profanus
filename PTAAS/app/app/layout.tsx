import type { Metadata, Viewport } from "next";
import { cookies, headers } from "next/headers";
import { Chakra_Petch, IBM_Plex_Sans, JetBrains_Mono } from "next/font/google";
import { HashScroll } from "@/components/site/hash-scroll";
import { ThemeProvider, type Theme } from "@/components/ui/theme";
import { ReactBitsButtonRuntime } from "@/components/ui/reactbits-button-runtime";
import { OG_BASE, publicBaseUrl, twitterFrom } from "@/lib/site";
import "./globals.css";

/**
 * Tipografia: Chakra Petch 600/700 em caixa alta só para display;
 * JetBrains Mono para dado (hosts, datas, números, HUD), com zero cortado
 * e números tabulares; IBM Plex Sans para prosa e títulos do console.
 */
const chakra = Chakra_Petch({
  subsets: ["latin", "latin-ext"],
  weight: ["600", "700"],
  variable: "--font-chakra",
  display: "swap",
});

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
  twitter: twitterFrom(TITLE, DESCRIPTION),
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  colorScheme: "dark light",
  themeColor: "#050506",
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
      className={`${theme === "light" ? "theme-light" : ""} ${chakra.variable} ${jetbrains.variable} ${plex.variable} scroll-smooth motion-reduce:scroll-auto`}
    >
      <body className="min-h-dvh bg-ink font-sans text-text antialiased">
        <HashScroll />
        <ThemeProvider initialTheme={theme}>
          {children}
          <ReactBitsButtonRuntime />
        </ThemeProvider>
      </body>
    </html>
  );
}
