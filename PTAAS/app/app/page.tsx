import type { Metadata } from "next";
import "@/components/landing/landing.css";
import { NavDock } from "@/components/site/nav-dock";
import { Hero } from "@/components/landing/hero";
import { ClientsMarquee } from "@/components/landing/clients-marquee";
import { FindingArtifact } from "@/components/landing/finding-artifact";
import { HowItWorks } from "@/components/landing/how-it-works";
import { Coverage } from "@/components/landing/coverage";
import { Plans } from "@/components/landing/plans";
import { Faq } from "@/components/landing/faq";
import { FinalCta } from "@/components/landing/final-cta";
import { Footer } from "@/components/landing/footer";
import { ScrollProgress, ScrollStatement } from "@/components/landing/scroll-reveal";

export const metadata: Metadata = {
  title: {
    absolute: "Profanus — verificação contínua de superfície, com prova",
  },
  description:
    "Varredura contínua de superfície com prova. Cada achado traz pedido, resposta, impacto, correção e hash. A posse é confirmada antes do primeiro teste.",
  alternates: { canonical: "/" },
  openGraph: {
    title: "Profanus — verificação contínua de superfície, com prova",
    description:
      "Varredura contínua de superfície com prova: pedido, resposta, impacto, correção e hash em cada achado.",
    url: "/",
    type: "website",
  },
};

export default function Home() {
  return (
    <>
      <ScrollProgress />
      <NavDock />
      <main className="overflow-x-clip bg-void-950 text-alabaster-100">
        <Hero />
        <ClientsMarquee />
        <FindingArtifact />
        <HowItWorks />
        <Coverage />
        <ScrollStatement text="Sem posse comprovada, nenhum pedido sai. Com posse, cada achado chega com o pedido, a resposta e o hash que o sela." />
        <Plans />
        <Faq />
        <FinalCta />
      </main>
      <Footer />
    </>
  );
}
