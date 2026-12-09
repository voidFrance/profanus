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
import { JsonLd } from "@/components/seo/json-ld";
import { QUESTIONS } from "@/components/landing/faq";
import { OG_BASE, twitterFrom } from "@/lib/site";
import { faqPage, organizationGraph } from "@/lib/structured-data";

const HOME_TITLE = "Profanus — pentest operado, cada achado com prova";
const HOME_OG_DESCRIPTION =
  "Pentest operado, com prova: aponte o domínio, prove a posse e receba cada falha com pedido, resposta e hash.";

export const metadata: Metadata = {
  title: {
    absolute: HOME_TITLE,
  },
  description:
    "Você aponta o domínio e prova a posse por DNS. Um operador roda a varredura e entrega cada falha com pedido, resposta e hash, num relatório assinado. A partir de R$ 99/mês.",
  alternates: { canonical: "/" },
  openGraph: {
    ...OG_BASE,
    title: HOME_TITLE,
    description: HOME_OG_DESCRIPTION,
    url: "/",
  },
  twitter: twitterFrom(HOME_TITLE, HOME_OG_DESCRIPTION),
};

export default function Home() {
  return (
    <div className="grain scanlines relative isolate bg-void-950 text-alabaster-100">
      <JsonLd data={organizationGraph()} />
      <JsonLd data={faqPage(QUESTIONS)} />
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
