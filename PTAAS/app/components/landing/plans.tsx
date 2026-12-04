import { Spark } from "@/components/fx/cta-motion";
import { Reveal } from "@/components/landing/motion-primitives";
import { CountTo } from "@/components/landing/motion-kit";
import { PointerLight } from "@/components/landing/pointer-light";
import { SectionShell } from "@/components/landing/section-shell";
import { PLANS, planCta } from "@/app/precos/plans";
import {
  BillingPeriodProvider,
  BillingPeriodToggle,
  PlanCtaLink,
  PlanPrice,
} from "@/app/precos/billing";


/** Planos: quatro colunas de bordas partilhadas, um CTA por plano, sem checkout nesta página. */
export function Plans() {
  return (
    <SectionShell
      id="planos"
      titleId="planos-title"
      className="border-t border-void-700"
    >
      <BillingPeriodProvider>
        <Reveal>
          <h2
            id="planos-title"
            className="font-display text-h2 font-bold uppercase text-alabaster-100"
          >
            Planos.
            <span className="block text-ember-text">
              Contínuo, não trimestral.
            </span>
          </h2>
          <p className="mt-5 max-w-2xl text-pretty text-body text-alabaster-300">
            A diferença entre os planos não é a qualidade do achado. É quanta
            superfície fica vigiada, com que frequência e por quanto tempo a prova
            fica disponível.
          </p>
        </Reveal>

        <div className="mt-6">
          <BillingPeriodToggle />
        </div>

        <div className="mt-8 grid gap-px border border-void-700 bg-void-700 md:grid-cols-2 xl:grid-cols-4">
          {PLANS.map((plan) => {
            const cta = planCta(plan);
            const ctaClassName = `group inline-flex h-11 w-full items-center justify-center gap-2 font-mono text-micro font-medium uppercase transition-colors duration-140 ease-smooth active:translate-y-px ${
              plan.featured
                ? "cta-sheen bg-ember text-on-ember hover-fine:bg-ember-hot active:bg-blood active:text-alabaster-100"
                : "border border-line-ui text-alabaster-100 hover-fine:border-alabaster-400 hover-fine:bg-void-800"
            }`;
            const ctaContent = (
              <>
                {cta.label}
                <span
                  aria-hidden="true"
                  className="inline-block transition-transform duration-140 ease-snap group-hover-fine:translate-x-[2px] group-hover-fine:-translate-y-[2px]"
                >
                  ↗
                </span>
              </>
            );

            return (
              <article
                key={plan.code}
                className={`lift relative isolate flex min-w-0 flex-col overflow-hidden p-4 font-extrabold sm:p-8 ${
                  plan.featured
                    ? "border-t-2 border-ember bg-void-900"
                    : "bg-void-950"
                }`}
              >
                <PointerLight />
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-mono text-micro font-medium uppercase text-alabaster-300">
                    {plan.name}
                  </h3>
                  {plan.featured ? (
                    <span className="shrink-0 border border-ember px-1.5 py-0.5 font-mono text-micro font-medium uppercase text-ember-text">
                      RECOMENDADO
                    </span>
                  ) : null}
                </div>

                <p className="mt-4 min-h-[3.5rem] text-balance text-body text-alabaster-300">
                  {plan.pitch}
                </p>

                <p className="mt-5 flex items-baseline gap-2">
                  {plan.credits === null ? (
                    <span className="font-mono text-h2 font-extrabold uppercase leading-none tracking-[-0.02em] text-alabaster-100">
                      Sob consulta
                    </span>
                  ) : (
                    <>
                      <CountTo
                        value={plan.credits}
                        className="font-mono text-h2 font-extrabold leading-none tracking-[-0.02em] tabular-nums text-alabaster-100"
                      />{" "}
                      <span className="font-mono text-micro text-alabaster-400">
                        créditos/mês
                      </span>
                    </>
                  )}
                </p>

                <PlanPrice
                  plan={plan}
                  className="mt-2 font-mono text-micro tabular-nums text-alabaster-400"
                  equivalentClassName="mt-1 font-mono text-[10px] leading-4 tabular-nums text-alabaster-400"
                />

                <ul className="mt-5 flex flex-col gap-3 border-t border-void-700 pt-5 text-body text-alabaster-300">
                  {plan.bullets.map((item) => (
                    <li key={item} className="flex items-start gap-3">
                      <span
                        aria-hidden="true"
                        className="w-3 shrink-0 font-mono text-ember-text"
                      >
                        +
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-auto pt-8">
                  <Spark className="block">
                    <PlanCtaLink plan={plan} className={ctaClassName}>
                      {ctaContent}
                    </PlanCtaLink>
                  </Spark>
                </div>
              </article>
            );
          })}
        </div>

        <p className="mt-5 font-mono text-micro text-alabaster-400">
          Cada plano é uma cota mensal de créditos, debitados por varredura
          conforme o perfil.
          O contrato define alvos, janela de resposta e SLA.
        </p>
      </BillingPeriodProvider>
    </SectionShell>
  );
}
