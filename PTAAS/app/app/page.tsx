import type { Metadata } from "next";
import { headers } from "next/headers";
import "@/components/landing/historia/estilo/historia.css";
import { NavDock } from "@/components/site/nav-dock";
import { QUESTIONS } from "@/components/landing/faq";
import { Footer } from "@/components/landing/footer";
import { ShipOrDieModal } from "@/components/landing/shipordie-modal";
import { Historia, Sinal } from "@/components/landing/historia/historia";
import { Cenario } from "@/components/landing/historia/secoes/cenario";
import { Chamada } from "@/components/landing/historia/secoes/chamada";
import { Clientes } from "@/components/landing/historia/secoes/clientes";
import { Dominio } from "@/components/landing/historia/secoes/dominio";
import { Passos } from "@/components/landing/historia/secoes/passos";
import { Perguntas } from "@/components/landing/historia/secoes/perguntas";
import { Planos } from "@/components/landing/historia/secoes/planos";
import { Portas } from "@/components/landing/historia/secoes/portas";
import { Relatorio } from "@/components/landing/historia/secoes/relatorio";
import { Topo } from "@/components/landing/historia/secoes/topo";
import { JsonLd } from "@/components/seo/json-ld";
import { NONCE_HEADER } from "@/lib/csp";
import { OG_BASE, twitterFrom } from "@/lib/site";
import { faqPage, organizationGraph } from "@/lib/structured-data";

const HOME_TITLE = "Pentest para Sites e APIs com Prova de Cada Falha · Profanus";
const HOME_DESCRIPTION =
  "Teste de intrusão (pentest) e análise de vulnerabilidades para sites e APIs no Brasil. Relatório de pentest com evidência e hash. A partir de R$ 99/mês.";

export const metadata: Metadata = {
  title: {
    absolute: HOME_TITLE,
  },
  description: HOME_DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: {
    ...OG_BASE,
    title: HOME_TITLE,
    description: HOME_DESCRIPTION,
    url: "/",
  },
  twitter: twitterFrom(HOME_TITLE, HOME_DESCRIPTION),
};

export default async function Home() {
  const nonce = (await headers()).get(NONCE_HEADER) ?? undefined;
  return (
    <div className="historia-pagina relative isolate bg-void-950 text-alabaster-100">
      <JsonLd data={organizationGraph()} />
      <JsonLd data={faqPage(QUESTIONS)} />
      <div aria-hidden="true" className="historia-progresso" />
      <NavDock />
      <Historia>
        <Cenario />
        <main id="conteudo" tabIndex={-1}>
          <Topo />
          <Sinal nonce={nonce} />
          <Dominio />
          <Portas />
          <Relatorio />
          <Passos />
          <Clientes />
          <Planos />
          <Perguntas />
          <Chamada />
        </main>
      </Historia>
      <div className="relative z-10">
        <Footer />
      </div>
      <ShipOrDieModal />
    </div>
  );
}
