import type { Metadata } from "next";
import "@/components/landing/landing.css";
import "@/components/landing/reveal.css";
import { NavDock } from "@/components/site/nav-dock";
import { RevealRoot } from "@/components/landing/reveal-root";
import { Hero } from "@/components/landing/hero";
import { ClientsMarquee } from "@/components/landing/clients-marquee";
import { Plans } from "@/components/landing/plans";
import { Faq } from "@/components/landing/faq";
import { FinalCta } from "@/components/landing/final-cta";
import { Footer } from "@/components/landing/footer";
import { ScrollProgress } from "@/components/landing/scroll-reveal";

export const metadata: Metadata = {
  title: {
    absolute: "Profanus — pentest operado, cada achado com prova",
  },
  description:
    "Você aponta o domínio e prova a posse por DNS. Um operador roda a varredura e entrega cada falha com pedido, resposta e hash, num relatório assinado. A partir de R$ 99/mês.",
  alternates: { canonical: "/" },
  openGraph: {
    title: "Profanus — pentest operado, cada achado com prova",
    description:
      "Pentest operado, com prova: aponte o domínio, prove a posse e receba cada falha com pedido, resposta e hash.",
    url: "/",
    type: "website",
    images: [
      {
        url: "/og.png?v=2",
        width: 1200,
        height: 630,
        alt: "Profanus — pentest operado, cada achado com prova",
      },
    ],
  },
};

export default function Home() {
  return (
    <div className="grain scanlines relative isolate bg-void-950 text-alabaster-100">
      <ScrollProgress />
      <RevealRoot />
      <NavDock />
      <div className="mx-auto max-w-[1440px] border-x border-void-700">
      <main className="overflow-x-clip">
        <Hero />
        <ClientsMarquee />
        <Plans />
        <Faq />
        <FinalCta />
      </main>
      <Footer />
      </div>
    </div>
  );
}
