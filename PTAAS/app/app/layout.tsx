import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Geist, Geist_Mono } from "next/font/google";
import tokens from "@/design/tokens.json";
import "./globals.css";

// Geist para títulos e texto, Geist Mono para código, hash e números
// (linguagem visual de referência escolhida pelo dono em 29/11/2026).
const body = Geist({
  subsets: ["latin"],
  variable: "--font-body-face",
  display: "swap",
});

const mono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-mono-face",
  display: "swap",
});

const TITLE = "Profanus · pentest contínuo com prova anexada";
const DESCRIPTION =
  "Pentest contínuo nos domínios que você comprova serem seus. Cada achado traz pedido, resposta, impacto, correção e hash SHA-256.";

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
      className={`${body.variable} ${mono.variable} scroll-smooth motion-reduce:scroll-auto`}
    >
      <body className="min-h-dvh bg-ink font-sans text-text antialiased selection:bg-ember/30 selection:text-text">
        {children}
      </body>
    </html>
  );
}
