import type { Metadata } from "next";
import "@/components/landing/landing.css";
import { NavDock } from "@/components/site/nav-dock";
import { Hero } from "@/components/landing/hero";
import { HowItWorks } from "@/components/landing/how-it-works";
import { AttackSection } from "@/components/landing/attack-section";
import { Coverage } from "@/components/landing/coverage";
import { Plans } from "@/components/landing/plans";
import { Faq } from "@/components/landing/faq";
import { FinalCta } from "@/components/landing/final-cta";
import { Footer } from "@/components/landing/footer";

export const metadata: Metadata = {
  title: {
    absolute: "Profanus · pentest contínuo com prova anexada",
  },
  description:
    "Pentest contínuo nos domínios que você comprova serem seus. Cada achado traz pedido, resposta, impacto, correção e hash SHA-256.",
  alternates: { canonical: "/" },
  openGraph: {
    title: "Profanus · pentest contínuo com prova anexada",
    description:
      "Cada achado traz pedido, resposta, impacto, correção e hash SHA-256.",
    url: "/",
    type: "website",
  },
};

export default function Home() {
  return (
    <>
      <NavDock />
      <main className="overflow-x-clip bg-void-950 text-alabaster-100">
        <Hero />
        <HowItWorks />
        <AttackSection />
        <Coverage />
        <Plans />
        <Faq />
        <FinalCta />
      </main>
      <Footer />
    </>
  );
}
