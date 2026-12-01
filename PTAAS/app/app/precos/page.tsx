import type { Metadata } from "next";
import Link from "next/link";
import { SiteShell } from "./_components/site-shell";
import { publicBaseUrl } from "./_components/base-url";
import { Frame } from "@/components/hud/frame";
import { SectionLabel } from "@/components/hud/section-label";
import { PLANS } from "./plans";

export const metadata: Metadata = {
  metadataBase: publicBaseUrl(),
  title: "Preços",
  description:
    "Três regimes de verificação contínua: Essencial, Contínuo e Operado. Alvos, cadência e retenção de evidência. Preços em BRL, sob proposta comercial.",
  alternates: { canonical: "/precos" },
  openGraph: {
    title: "Preços · Profanus",
    description:
      "Essencial, Contínuo e Operado: alvos, cadência e retenção de evidência. Preços em BRL, sob proposta.",
    url: "/precos",
  },
};

export default function PrecosPage() {
  return (
    <SiteShell current="precos">
      <section aria-labelledby="precos-title" className="border-b border-void-700">
        <div className="mx-auto max-w-[1280px] px-4 pb-13 pt-24 md:px-6 lg:px-8 lg:pt-32">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:gap-8">
            <SectionLabel index="06" className="shrink-0 lg:w-40 lg:pt-3">
              Planos
            </SectionLabel>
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
                Proposta comercial em BRL, activada depois da posse validada.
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
          <p className="max-w-[65ch] text-body text-alabaster-300">
            Todos os planos incluem posse comprovada, evidência selada com
            SHA-256 e relatório .md por varredura.
          </p>

          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {PLANS.map((plan) => (
              <Frame
                key={plan.code}
                variant={plan.featured ? "accent" : "default"}
                header={plan.name}
                meta={plan.featured ? "RECOMENDADO" : undefined}
                className="flex h-full flex-col"
              >
                <div className="flex flex-1 flex-col p-5">
                  <p className="text-body text-alabaster-300">{plan.pitch}</p>

                  <div className="mt-5">
                    <p className="hud-micro h-4">
                      {plan.from ? "a partir de" : null}
                    </p>
                    <p className="mt-1 font-display text-h2 uppercase leading-none text-alabaster-100 tabular-nums">
                      {plan.price}
                      <span className="ml-2 font-mono text-micro font-medium normal-case text-alabaster-400">
                        {plan.period}
                      </span>
                    </p>
                  </div>

                  <ul className="mt-5 flex flex-col gap-3 border-t border-void-700 py-5">
                    {plan.bullets.map((item) => (
                      <li key={item} className="flex gap-3 text-body text-alabaster-300">
                        <span
                          aria-hidden="true"
                          className="mt-2 block size-1.5 shrink-0 bg-line-ui"
                        />
                        <span className="min-w-0 break-words tabular-nums">{item}</span>
                      </li>
                    ))}
                  </ul>

                  <Link
                    href="/#pedido"
                    className={[
                      "mt-auto inline-flex h-11 items-center justify-center border px-4 font-mono text-micro font-medium uppercase",
                      "transition-[background-color,border-color,color] duration-140 ease-smooth active:translate-y-px",
                      plan.featured
                        ? "border-ember bg-ember text-on-ember hover:bg-ember-hot active:bg-blood active:text-alabaster-100"
                        : "border-line-ui text-alabaster-100 hover:border-alabaster-400 hover:bg-void-800",
                    ].join(" ")}
                  >
                    Pedir proposta
                  </Link>
                </div>
              </Frame>
            ))}
          </div>

          <p className="mt-8 max-w-[65ch] border-t border-void-700 pt-5 text-micro normal-case tracking-normal text-alabaster-400">
            Os valores são uma proposta comercial em BRL, por mês e sem
            impostos. Não há checkout, cobrança nem Pix nesta página; o
            contrato define alvos, janela de resposta e SLA.
          </p>
        </div>
      </section>
    </SiteShell>
  );
}
