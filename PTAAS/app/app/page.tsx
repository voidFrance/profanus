import type { Metadata } from "next";
import "@/components/landing/home.css";
import "@/components/landing/landing.css";
import "@/components/landing/reveal.css";
import { NavDock } from "@/components/site/nav-dock";
import { RevealRoot } from "@/components/landing/reveal-root";
import { Hero, Process } from "@/components/landing/hero";
import { LatestRuns } from "@/components/landing/latest-runs";
import { loadShowcaseRuns } from "@/lib/showcase-runs";
import { ClientsMarquee } from "@/components/landing/clients-marquee";
import { ReportSample } from "@/components/landing/report-sample";
import { Plans } from "@/components/landing/plans";
import { Faq } from "@/components/landing/faq";
import { FinalCta } from "@/components/landing/final-cta";
import { Footer } from "@/components/landing/footer";
import { JsonLd } from "@/components/seo/json-ld";
import { QUESTIONS } from "@/components/landing/faq";
import { OG_BASE, OG_IMAGE } from "@/lib/site";
import { faqPage, organizationGraph } from "@/lib/structured-data";

const TITLE = "Pentest para Sites e APIs com Prova de Cada Falha · Profanus";
const DESCRIPTION =
  "Teste de intrusão (pentest) e análise de vulnerabilidades para sites e APIs no Brasil. Relatório de pentest com evidência e hash. A partir de R$ 99/mês.";
const IMAGES = [{ ...OG_IMAGE, alt: TITLE }];

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: {
    ...OG_BASE,
    title: TITLE,
    description: DESCRIPTION,
    images: IMAGES,
    url: "/",
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
    images: IMAGES,
  },
};

/** A vitrine de varreduras se refaz a cada minuto; o resto da pagina segue estatico. */
export const revalidate = 60;

export default async function Home() {
  const showcaseRuns = await loadShowcaseRuns();

  return (
    <div className="pf-home relative isolate bg-void-950 text-alabaster-100">
      <JsonLd data={organizationGraph()} />
      <JsonLd data={faqPage(QUESTIONS)} />
      <RevealRoot />
      <NavDock />
      <div className="pf-content">
      <main id="conteudo" tabIndex={-1}>
        <Hero />
        <ClientsMarquee />
        <ReportSample />
        <Process />
        <LatestRuns runs={showcaseRuns} />
        <Plans />
        <Faq />
        <FinalCta />
      </main>
      <Footer />
      </div>
    </div>
  );
}
