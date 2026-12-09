import type { Metadata } from "next";
import { SiteShell } from "./_components/site-shell";
import { JsonLd } from "@/components/seo/json-ld";
import { OG_BASE, twitterFrom } from "@/lib/site";
import { pentestService } from "@/lib/structured-data";
import { Frame } from "@/components/hud/frame";
import { PLANS, planCreditCount, planCta } from "./plans";
import {
  BillingPeriodProvider,
  BillingPeriodToggle,
  PlanCtaLink,
  PlanPrice,
} from "./billing";
import { ProposalForm } from "./_components/proposal-form";

const OG_TITLE = "Preços · Profanus";
const OG_DESCRIPTION =
  "Essencial, Contínuo, Operado e Enterprise: alvos, cadência e retenção de evidência. A partir de R$ 99 por mês.";

export const metadata: Metadata = {
  title: "Preços",
  description:
    "Quatro regimes de verificação contínua: Essencial, Contínuo, Operado e Enterprise. Alvos, cadência e retenção de evidência. A partir de R$ 99 por mês.",
  alternates: { canonical: "/precos" },
  openGraph: {
    ...OG_BASE,
    title: OG_TITLE,
    description: OG_DESCRIPTION,
    url: "/precos",
  },
  twitter: twitterFrom(OG_TITLE, OG_DESCRIPTION),
};

export default function PrecosPage() {
  return (
    <SiteShell current="precos">
      <JsonLd data={pentestService()} />
      <section
        aria-labelledby="precos-title"
        className="border-b border-void-700"
      >
        <div className="mx-auto max-w-[1280px] px-4 pb-13 pt-24 md:px-6 lg:px-8 lg:pt-32">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:gap-8">
            <div>
              <h1
                id="precos-title"
                className="max-w-3xl text-balance font-display text-display uppercase text-alabaster-100"
              >
                Planos.
                <span className="mt-1 block text-alabaster-300">
                  Contínuo, não trimestral.
                </span>
              </h1>
              <p className="mt-5 max-w-[65ch] text-body text-alabaster-300">
                Cada plano é uma cota mensal de créditos. A cobrança começa
                depois de confirmada a posse do domínio.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="planos-title">
        <div className="mx-auto max-w-[1280px] px-4 py-13 md:px-6 lg:px-8 lg:py-24">
          <h2 id="planos-title" className="sr-only">
            Planos
          </h2>
          <BillingPeriodProvider>
            <p className="max-w-[65ch] text-body text-alabaster-300">
              Todos os planos incluem posse comprovada, evidência selada com
              SHA-256 e relatório .md por varredura.
            </p>

            <div className="mt-6">
              <BillingPeriodToggle />
            </div>

            <div className="mt-8 grid gap-5 md:grid-cols-2 xl:grid-cols-4">
              {PLANS.map((plan) => (
                <Frame
                  key={plan.code}
                  variant={plan.featured ? "accent" : "default"}
                  header={plan.name}
                  meta={plan.featured ? "RECOMENDADO" : undefined}
                  className="flex h-full flex-col font-extrabold"
                >
                  <div className="flex flex-1 flex-col p-5">
                    <p className="text-body text-alabaster-300">{plan.pitch}</p>

                    <div className="mt-5">
                      <p className="hud-micro h-4" />
                      <p className="mt-1 flex items-baseline gap-2 font-mono text-h2 font-extrabold uppercase leading-none tracking-[-0.02em] text-alabaster-100 tabular-nums">
                        {planCreditCount(plan) ?? "Sob consulta"}{" "}
                        {plan.credits !== null ? (
                          <span className="text-micro normal-case tracking-normal text-alabaster-400">
                            créditos/mês
                          </span>
                        ) : null}
                      </p>
                      <PlanPrice
                        plan={plan}
                        className="mt-2 font-mono text-micro normal-case tabular-nums text-alabaster-400"
                        equivalentClassName="mt-1 font-mono text-[10px] leading-4 normal-case tabular-nums text-alabaster-400"
                      />
                    </div>

                    <ul className="mt-5 flex flex-col gap-3 border-t border-void-700 py-5">
                      {plan.bullets.map((item) => (
                        <li
                          key={item}
                          className="flex gap-3 text-body text-alabaster-300"
                        >
                          <span
                            aria-hidden="true"
                            className="mt-2 block size-1.5 shrink-0 bg-line-ui"
                          />
                          <span className="min-w-0 break-words tabular-nums">
                            {item}
                          </span>
                        </li>
                      ))}
                    </ul>

                    <PlanCtaLink
                      plan={plan}
                      className={[
                        "mt-auto inline-flex h-11 items-center justify-center border px-4 font-mono text-micro font-medium uppercase",
                        "transition-[background-color,border-color,color] duration-140 ease-smooth active:translate-y-px",
                        plan.featured
                          ? "border-ember bg-ember text-on-ember hover:bg-ember-hot active:bg-blood active:text-alabaster-100"
                          : "border-line-ui text-alabaster-100 hover:border-alabaster-400 hover:bg-void-800",
                      ].join(" ")}
                    >
                      {planCta(plan).label}
                      <span className="sr-only"> · plano {plan.name}</span>
                    </PlanCtaLink>
                  </div>
                </Frame>
              ))}
            </div>
          </BillingPeriodProvider>

          <p className="mt-8 max-w-[65ch] border-t border-void-700 pt-5 text-micro normal-case tracking-normal text-alabaster-400">
            Os planos são cobrados em créditos, debitados por varredura conforme
            o perfil (rápido, padrão ou profundo). O contrato define alvos,
            janela de resposta e SLA.
          </p>
        </div>
      </section>

      <section
        id="proposta"
        aria-labelledby="proposta-title"
        className="scroll-mt-16 border-t border-void-700"
      >
        <div className="mx-auto grid max-w-[1280px] gap-8 px-4 py-13 md:px-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-13 lg:px-8 lg:py-24">
          <div>
            <h2
              id="proposta-title"
              className="text-balance font-display text-h2 uppercase text-alabaster-100"
            >
              Pedir proposta.
            </h2>
            <p className="mt-5 max-w-[65ch] text-body text-alabaster-300">
              Escolha o plano e diga quantos domínios quer verificar. A
              proposta volta com alvos, cadência e preço final para o seu
              escopo. Nenhum domínio é informado aqui.
            </p>
          </div>
          <Frame header="Pedido" className="min-w-0">
            <div className="p-5">
              <ProposalForm />
            </div>
          </Frame>
        </div>
      </section>
    </SiteShell>
  );
}
