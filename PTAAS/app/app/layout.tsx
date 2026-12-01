import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Chakra_Petch, JetBrains_Mono } from "next/font/google";
import tokens from "@/design/tokens.json";
import "./globals.css";

/**
 * Tipografia: Chakra Petch 600/700 em caixa alta só para display;
 * JetBrains Mono para todo o resto (corpo, dados, HUD), com zero cortado
 * e números tabulares.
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

const TITLE = "Profanus — verificação contínua de superfície, com prova";
const DESCRIPTION =
  "PTaaS em fases E0–E5. Superfície de ataque verificada, cada achado com evidência, hash e um artefacto .md pronto para IA.";

export const metadata: Metadata = {
  metadataBase: new URL("https://profanus.example"),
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
      className={`${chakra.variable} ${jetbrains.variable} scroll-smooth motion-reduce:scroll-auto`}
    >
      <body className="min-h-dvh bg-ink font-sans text-text antialiased">
        {children}
      </body>
    </html>
  );
}
