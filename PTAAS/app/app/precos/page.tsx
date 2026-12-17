import type { Metadata } from "next";
import { SiteShell } from "./_components/site-shell";
import { JsonLd } from "@/components/seo/json-ld";
import { OG_BASE, OG_IMAGE } from "@/lib/site";
import { breadcrumbList, faqPage, pentestService } from "@/lib/structured-data";
import { PlanComparison } from "./plan-comparison";
import { ProposalForm } from "./_components/proposal-form";

const TITLE = "Planos e Preços de Pentest Contínuo (PTaaS)";
const DESCRIPTION =
  "Quanto custa um pentest contínuo? Compare os planos Essencial, Contínuo, Operado e Enterprise para sites e APIs. A partir de R$ 99/mês.";

const PRICING_FAQ = [
  {
    question: "Quanto custa um pentest contínuo na Profanus?",
    answer:
      "Os planos públicos começam em R$ 99/mês no Essencial (até 5 alvos, varredura semanal), R$ 199/mês no Contínuo (até 20 alvos, varredura diária) e R$ 899/mês no Operado (até 100 alvos, a cada 6 horas, com operador dedicado). O Enterprise começa em R$ 2.500/mês com escopo e SLA em contrato.",
  },
  {
    question: "Qual a diferença entre scanner de vulnerabilidades e pentest operado?",
    answer:
      "Na Profanus, as varreduras rodam em fases com comprovação de posse do domínio e entregam cada falha com pedido, resposta e hash em relatório .md. No plano Operado, um especialista dedicado revisa os achados críticos e acompanha a correção junto com a sua equipe.",
  },
  {
    question: "Há desconto no pagamento anual?",
    answer:
      "Sim. Nos planos Essencial, Contínuo e Operado, a cobrança anual corresponde a 10 mensalidades (R$ 990/ano, R$ 1.990/ano e R$ 8.990/ano).",
  },
] as const;

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/precos" },
  openGraph: {
    ...OG_BASE,
    title: `${TITLE} · Profanus`,
    description: DESCRIPTION,
    url: "/precos",
  },
  twitter: {
    card: "summary_large_image",
    title: `${TITLE} · Profanus`,
    description: DESCRIPTION,
    images: [OG_IMAGE.url],
  },
};

export default function PrecosPage() {
  return (
    <SiteShell current="precos">
      <JsonLd data={pentestService()} />
      <JsonLd
        data={breadcrumbList([
          { name: "Início", path: "/" },
          { name: "Preços", path: "/precos" },
        ])}
      />
      <JsonLd data={faqPage(PRICING_FAQ)} />
      <section
        aria-labelledby="precos-title"
        className="border-b border-void-700"
      >
        <div className="mx-auto max-w-[1280px] px-5 py-8 lg:px-8 lg:py-13">
          <h1
            id="precos-title"
            className="text-balance text-[40px] font-semibold leading-[44px] tracking-[-0.03em]"
          >
            Planos e preços
          </h1>
          <p className="mt-3 max-w-[65ch] text-base leading-6 text-alabaster-300">
            Compare os créditos mensais, a frequência das verificações e o suporte de cada plano.
          </p>
        </div>
      </section>

      <section aria-labelledby="planos-title">
        <div className="mx-auto max-w-[1280px] px-5 py-8 lg:px-8 lg:py-13">
          <h2 id="planos-title" className="sr-only">
            Planos
          </h2>
          <PlanComparison />
        </div>
      </section>

      <section
        id="proposta"
        aria-labelledby="proposta-title"
        className="scroll-mt-26 border-t border-void-700"
      >
        <div className="mx-auto grid max-w-[1280px] gap-8 px-5 py-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-13 lg:px-8 lg:py-13">
          <div>
            <h2
              id="proposta-title"
              className="text-balance text-2xl font-semibold leading-[30px] tracking-[-0.02em] text-alabaster-100"
            >
              Pedir proposta
            </h2>
            <p className="mt-3 max-w-[65ch] text-base leading-6 text-alabaster-300">
              Escolha o plano e diga quantos domínios quer verificar. A
              proposta volta com alvos, cadência e preço final para o seu
              escopo. Nenhum domínio é informado aqui.
            </p>
          </div>
          <div className="min-w-0 lg:border-l lg:border-void-700 lg:pl-13">
            <ProposalForm />
          </div>
        </div>
      </section>

      <section
        id="duvidas-precos"
        aria-labelledby="duvidas-precos-title"
        className="scroll-mt-26 border-t border-void-700"
      >
        <div className="mx-auto max-w-[1280px] px-5 py-8 lg:px-8 lg:py-13">
          <h2
            id="duvidas-precos-title"
            className="text-balance text-2xl font-semibold leading-[30px] tracking-[-0.02em] text-alabaster-100"
          >
            Dúvidas sobre planos e preços
          </h2>
          <div className="mt-5 max-w-3xl border-t border-void-700">
            {PRICING_FAQ.map((item) => (
              <details
                key={item.question}
                className="group border-b border-void-700"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 text-base font-medium text-alabaster-100 [&::-webkit-details-marker]:hidden">
                  {item.question}
                </summary>
                <p className="max-w-[68ch] pb-5 text-base leading-6 text-alabaster-300">
                  {item.answer}
                </p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </SiteShell>
  );
}
