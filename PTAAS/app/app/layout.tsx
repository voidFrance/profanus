import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { JetBrains_Mono, Mona_Sans } from "next/font/google";
import tokens from "@/design/tokens.json";
import { publicBaseUrl } from "@/app/precos/_components/base-url";
import "./globals.css";

/**
 * Tipografia: Mona Sans (variável em largura 75–125 e peso 200–900) para
 * títulos e interface — a largura é usada como voz (títulos expandidos,
 * contraponto condensado) e é animada nos títulos; JetBrains Mono para
 * dados técnicos (CWE, hashes, horários, payloads), com números tabulares.
 */
const mona = Mona_Sans({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-mona",
  display: "swap",
});

const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains",
  display: "swap",
});

const TITLE = "Profanus: pentest que prova cada achado";
const DESCRIPTION =
  "Testes autorizados e somente leitura na superfície HTTP de domínios com posse comprovada. Cada achado traz pedido, resposta, impacto, correção e hash SHA-256.";

export const metadata: Metadata = {
  // Mesma origem que sitemap, robots e /precos (PROFANUS_BASE_URL, docs/OPERACAO.md §3).
  metadataBase: publicBaseUrl(),
  title: {
    default: TITLE,
    template: "%s · Profanus",
  },
  description: DESCRIPTION,
  applicationName: "Profanus",
  category: "technology",
  keywords: [
    "PTaaS",
    "segurança ofensiva",
    "superfície de ataque",
    "verificação contínua",
    "achados",
    "evidência",
    "pentest",
    "teste de intrusão",
  ],
  authors: [{ name: "Profanus" }],
  creator: "Profanus",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "pt_BR",
    url: "/",
    siteName: "Profanus",
    title: TITLE,
    description: DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  colorScheme: "dark",
  themeColor: tokens.color.ink,
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Forces dynamic rendering so Next.js attaches the per-request CSP nonce from middleware headers
  await headers();
  return (
    <html
      lang="pt-BR"
      data-theme="dark"
      className={`${mona.variable} ${jetbrains.variable} scroll-smooth motion-reduce:scroll-auto`}
    >
      <body className="min-h-dvh bg-ink font-sans text-text antialiased selection:bg-ember/30 selection:text-text">
        {children}
      </body>
    </html>
  );
}
