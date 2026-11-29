import type { Metadata } from "next";
import "@/components/landing/landing.css";
import { NavDock } from "@/components/site/nav-dock";
import { Hero } from "@/components/landing/hero";
import { ClientsMarquee } from "@/components/landing/clients-marquee";
import { Method } from "@/components/landing/method";
import { EvidenceStory } from "@/components/landing/evidence-story";
import { Coverage } from "@/components/landing/coverage";
import { Plans } from "@/components/landing/plans";
import { Faq } from "@/components/landing/faq";
import { FinalCta } from "@/components/landing/final-cta";
import { Footer } from "@/components/landing/footer";
import { Guardian } from "@/components/guardian/guardian";

const TITLE = "Profanus: pentest que prova cada achado";
const DESCRIPTION =
  "Testes autorizados e somente leitura na superfície HTTP de domínios com posse comprovada. Cada achado traz pedido, resposta, impacto, correção e hash SHA-256.";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: { title: TITLE, description: DESCRIPTION, url: "/", type: "website" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

export default function Home() {
  return (
    <>
      <NavDock />
      <main id="conteudo" className="overflow-x-clip bg-bg text-fg">
        <Hero />
        <ClientsMarquee />
        <Method />
        <EvidenceStory />
        <Coverage />
        <Plans />
        <Faq />
        <FinalCta />
      </main>
      <Footer />
      <Guardian layout="public" />
    </>
  );
}
