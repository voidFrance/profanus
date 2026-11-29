import Link from "next/link";

const PLANS = [
  {
    code: "essencial",
    name: "Essencial",
    pitch: "Uma superfície pequena e conhecida, verificada toda semana.",
    price: "R$ 1.900",
    items: ["Até 5 alvos", "Varredura semanal", "Evidência guardada por 90 dias", "Relatório .md a cada varredura"],
    cta: "Falar com vendas",
    featured: false,
  },
  {
    code: "continuo",
    name: "Contínuo",
    pitch: "Para quem publica todo dia: a verificação acompanha o deploy.",
    price: "R$ 4.900",
    items: ["Até 25 alvos", "Reverificação diária", "Evidência guardada por 180 dias", "Alerta imediato em achado crítico"],
    cta: "Começar",
    featured: true,
  },
  {
    code: "operado",
    name: "Operado",
    pitch: "Uma pessoa do nosso time revisa os críticos e acompanha a correção.",
    price: "R$ 9.800",
    items: ["Até 100 alvos", "Reverificação a cada 6 horas", "Evidência guardada por 365 dias", "Bloqueio ativo no seu edge"],
    cta: "Falar com vendas",
    featured: false,
  },
] as const;

/** Planos como tabela de leitura: um CTA por plano, sem checkout aqui. */
export function Plans() {
  return (
    <section
      id="planos"
      aria-labelledby="planos-title"
      className="landing-section border-t border-void-700/60 px-5 sm:px-6"
    >
      <div className="mx-auto max-w-[1180px]">
        <h2
          id="planos-title"
          className="font-display text-[clamp(1.9rem,3.2vw,2.6rem)] font-semibold leading-[1.08] tracking-[-0.025em] text-alabaster-100"
        >
          Planos
        </h2>
        <p className="mt-4 max-w-[60ch] text-pretty text-base leading-relaxed text-alabaster-300">
          Todos os planos entregam o mesmo achado, com a mesma prova. Muda quanta
          superfície fica vigiada, com que frequência e por quanto tempo a
          evidência fica guardada.
        </p>

        <div className="mt-10 grid border-y border-void-700 lg:grid-cols-3 lg:divide-x lg:divide-void-700">
          {PLANS.map((plan) => (
            <article
              key={plan.code}
              className={`flex flex-col border-b border-void-700 py-8 last:border-b-0 lg:border-b-0 lg:px-8 lg:first:pl-0 lg:last:pr-0 ${
                plan.featured ? "bg-void-900/60 lg:px-8" : ""
              }`}
            >
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="font-display text-xl font-semibold text-alabaster-100">
                  {plan.name}
                </h3>
                {plan.featured ? (
                  <span className="text-[13px] font-medium text-ember-hot">Recomendado</span>
                ) : null}
              </div>
              <p className="mt-2 min-h-[3rem] text-[15px] leading-relaxed text-alabaster-300">
                {plan.pitch}
              </p>

              <p className="mt-6 flex items-baseline gap-1.5">
                <span className="font-display text-[2rem] font-semibold leading-none tracking-[-0.02em] tabular-nums text-alabaster-100">
                  {plan.price}
                </span>
                <span className="text-sm text-alabaster-400">por mês</span>
              </p>

              <ul className="mt-6 divide-y divide-void-700 border-t border-void-700 text-[15px] text-alabaster-300">
                {plan.items.map((item) => (
                  <li key={item} className="py-2.5">
                    {item}
                  </li>
                ))}
              </ul>

              <div className="mt-auto pt-7">
                <Link
                  href="/registro"
                  className={`inline-flex h-11 w-full items-center justify-center rounded-md text-sm font-medium transition-colors duration-(--motion-dur-2) ease-out ${
                    plan.featured
                      ? "bg-ember text-on-ember hover-fine:bg-blood"
                      : "border border-void-600 text-alabaster-100 hover-fine:border-ember/60"
                  }`}
                >
                  {plan.cta}
                </Link>
              </div>
            </article>
          ))}
        </div>

        <p className="mt-5 text-[13px] leading-relaxed text-alabaster-400">
          Valores em reais, por mês, sem impostos. O contrato define os alvos, a
          janela de resposta e o SLA.
        </p>
      </div>
    </section>
  );
}
