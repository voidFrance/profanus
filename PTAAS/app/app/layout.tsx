import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Chakra_Petch, IBM_Plex_Sans, JetBrains_Mono } from "next/font/google";
import { WarmLight } from "@/components/fx/warm-light";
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

const TITLE = "Profanus — verificação contínua de superfície, com prova";
const DESCRIPTION =
  "PTaaS em fases E0–E5. Superfície de ataque verificada, cada achado com evidência, hash e um artefato .md pronto para IA.";

export const metadata: Metadata = {
  metadataBase: new URL("https://profanus.com.br"),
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
    images: [
      {
        url: "/og.png?v=2",
        width: 1200,
        height: 630,
        alt: "Profanus — verificação contínua de superfície, com prova",
      },
    ],
  },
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
  colorScheme: "light",
  themeColor: "#f5f2ee",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Forces dynamic rendering so Next.js attaches the per-request CSP nonce from middleware headers
  await headers();
  return (
    <html
      lang="pt-BR"
      data-theme="dark"
      className={`${chakra.variable} ${jetbrains.variable} ${plex.variable} scroll-smooth motion-reduce:scroll-auto`}
    >
      <body className="min-h-dvh bg-ink font-sans text-text antialiased">
        {children}
        <WarmLight />
      </body>
    </html>
  );
}
