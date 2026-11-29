import Link from "next/link";
import { PLANS } from "@/app/precos/plans";

/**
 * Planos — lidos da fonte única `app/precos/plans.ts` (a landing antiga tinha
 * uma cópia com diferenças; ver relatório). Um só quadro com três colunas,
 * não três cartões soltos. Sem checkout: a CTA abre a criação da organização,
 * porque a proposta é ativada depois da posse validada.
 */
export function PlanGrid({ headingLevel = 3 }: { headingLevel?: 2 | 3 }) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <div className="grid overflow-hidden rounded-xl border border-border bg-border lg:grid-cols-3 lg:gap-px">
      {PLANS.map((plan) => (
        <article
          key={plan.code}
          aria-labelledby={`plano-${plan.code}`}
          className={`relative flex flex-col gap-0 border-b border-border p-6 last:border-b-0 sm:p-8 lg:border-b-0 ${
            plan.featured ? "bg-surface-2" : "bg-surface"
          }`}
        >
          {plan.featured ? <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[2px] bg-ember" /> : null}
          <div className="flex items-center justify-between gap-3">
            <Heading id={`plano-${plan.code}`} className="text-[18px] font-semibold text-fg">
              {plan.name}
            </Heading>
            {plan.featured ? (
              <span className="rounded-full border border-ember/50 px-2.5 py-0.5 text-[12px] font-medium text-accent-fg">
                Recomendado
              </span>
            ) : null}
          </div>
          <p className="mt-2 min-h-[3rem] text-[14px] leading-relaxed text-fg-2">{plan.pitch}</p>
          <p className="mt-6 text-[12.5px] text-fg-3">{plan.from ? "A partir de" : "Por mês"}</p>
          <p className="mt-1 flex items-baseline gap-1.5">
            <span className="text-[34px] font-semibold leading-none tracking-[-0.03em] text-fg tabular-nums">{plan.price}</span>
            <span className="text-[13px] text-fg-3">{plan.period}</span>
          </p>
          <ul className="mt-6 flex flex-col gap-2.5 border-t border-border pt-5">
            {plan.bullets.map((item) => (
              <li key={item} className="flex gap-2.5 text-[14px] leading-relaxed text-fg-2">
                <span aria-hidden="true" className="mt-[9px] size-[5px] shrink-0 rounded-full bg-ember" />
                <span className="first-letter:uppercase">{item}</span>
              </li>
            ))}
          </ul>
          <div className="mt-auto pt-8">
            <Link
              href="/registro"
              className={`inline-flex h-11 w-full items-center justify-center rounded-md text-[14px] font-medium transition-[transform,border-color,background-color] duration-(--motion-dur-hover) hover-fine:-translate-y-px ${
                plan.featured
                  ? "btn btn-primary glare border border-ember bg-ember text-on-ember"
                  : "border border-border-strong text-fg hover-fine:border-fg-3"
              }`}
            >
              Pedir proposta
              <span className="sr-only"> do plano {plan.name}</span>
            </Link>
          </div>
        </article>
      ))}
    </div>
  );
}

export const PLAN_TERMS =
  "Valores em BRL, por mês, sem impostos. Não há checkout nem cobrança no site: o contrato define alvos, janela de resposta e SLA. Todos os planos incluem posse comprovada, evidência selada com SHA-256 e relatório .md por varredura.";

export function Plans() {
  return (
    <section id="planos" aria-labelledby="planos-title" className="section-pad relative border-t border-border">
      <div className="wrap">
        <div className="max-w-2xl">
          <h2 id="planos-title" className="section-title">
            Planos.
          </h2>
          <p className="section-lead">
            A diferença não é a qualidade do achado: é quanta superfície fica vigiada, com que
            frequência e por quanto tempo a prova fica guardada.
          </p>
        </div>
        <div className="mt-12">
          <PlanGrid />
        </div>
        <p className="mt-5 max-w-3xl text-[13.5px] leading-relaxed text-fg-3">{PLAN_TERMS}</p>
      </div>
    </section>
  );
}
