import { PLANS, planCreditCount, planCta } from "./plans";
import {
  BillingPeriodProvider,
  BillingPeriodToggle,
  PlanCtaLink,
  PlanPrice,
} from "./billing";

export function PlanComparison() {
  return (
    <>
      <BillingPeriodProvider>
        <div className="flex flex-wrap items-center justify-between gap-5">
          <p className="max-w-[60ch] text-base leading-6 text-alabaster-300">
            Todos os planos incluem prova de posse, evidência selada com
            SHA-256 e relatório em Markdown por varredura.
          </p>
          <BillingPeriodToggle />
        </div>

        <div className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {PLANS.map((plan) => (
            <article
              key={plan.code}
              className={plan.featured
                ? "h-full overflow-hidden rounded-xl border-2 border-ember bg-void-900"
                : "h-full overflow-hidden rounded-xl border border-line-ui bg-void-950"}
            >
              <div className="flex h-full flex-col p-5 transition-colors duration-200 ease-smooth hover-fine:bg-void-850 focus-within:bg-void-850 motion-reduce:transition-none">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-2xl font-semibold tracking-[-0.02em]">{plan.name}</h3>
                  {plan.featured && <span className="text-sm text-ember-text">Recomendado</span>}
                </div>
                <p className="mt-3 text-sm leading-5 text-alabaster-300 md:min-h-15">{plan.pitch}</p>
                <div className="mt-5 md:min-h-26">
                  <PlanPrice
                    plan={plan}
                    className={plan.credits === null
                      ? "text-base font-semibold leading-6 tabular-nums"
                      : "text-2xl font-semibold leading-[30px] tracking-[-0.02em] tabular-nums"}
                    equivalentClassName="mt-1 text-sm tabular-nums text-alabaster-300"
                  />
                  <p className="mt-2 font-mono text-xs text-alabaster-300 tabular-nums">
                    {plan.credits === null ? "Créditos sob consulta" : `${planCreditCount(plan)} créditos/mês`}
                  </p>
                </div>

                <ul className="mt-5 flex flex-col gap-3 border-t border-void-700 py-5">
                  {plan.bullets.map((item) => (
                    <li
                      key={item}
                      className="flex gap-3 text-body text-alabaster-300"
                    >
                      <span
                        aria-hidden="true"
                        className="mt-2 block size-1 shrink-0 rounded-full bg-ember-text"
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
                    "mt-auto inline-flex min-h-11 items-center justify-center rounded-sm border px-4 py-2 text-center text-base font-semibold",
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
            </article>
          ))}
        </div>
      </BillingPeriodProvider>

      <p className="mt-8 max-w-[65ch] border-t border-void-700 pt-5 text-micro normal-case tracking-normal text-alabaster-400">
        Os planos são cobrados em créditos, debitados por varredura conforme
        o perfil (rápido, padrão ou profundo). O contrato define alvos,
        janela de resposta e SLA.
      </p>
    </>
  );
}
