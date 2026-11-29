"use client";

import Link from "next/link";
import { Magnetic, Reveal } from "@/components/landing/motion-primitives";
import { CountTo, PointerGlow, SplitWords } from "@/components/landing/motion-kit";
import { AnimatedIcon, type AnimatedIconName } from "@/components/ui/animated-icon";

const FEATURE_ICON: readonly AnimatedIconName[] = ["globe", "calendar", "document", "alert"];

const PLANS = [
  {
    code: "essencial",
    name: "Essencial",
    pitch: "Para uma superfície pequena e conhecida, verificada toda semana.",
    price: 1900,
    targets: "Até 5 alvos",
    cadence: "Varredura semanal",
    retention: "Evidência por 90 dias",
    artifact: "Relatório .md por varredura",
    cta: "Falar com vendas",
    featured: false,
  },
  {
    code: "continuo",
    name: "Contínuo",
    pitch: "A superfície muda todos os dias. A verificação também.",
    price: 4900,
    targets: "Até 25 alvos",
    cadence: "Reverificação diária",
    retention: "Evidência por 180 dias",
    artifact: "Alerta em achado crítico",
    cta: "Começar",
    featured: true,
  },
  {
    code: "operado",
    name: "Operado",
    pitch: "Um operador dedicado revê os críticos e acompanha a correção.",
    price: 9800,
    targets: "Até 100 alvos",
    cadence: "Reverificação a cada 6 h",
    retention: "Evidência por 365 dias",
    artifact: "Resposta ativa no seu edge",
    cta: "Falar com vendas",
    featured: false,
  },
] as const;

/** Planos: três cartões, um CTA por cartão, sem checkout nesta página. */
export function Plans() {
  return (
    <section
      id="planos"
      aria-labelledby="planos-title"
      className="landing-section relative px-5 sm:px-6"
    >
      <div className="mx-auto max-w-[1180px]">
        <Reveal>
          <h2
            id="planos-title"
            className="text-h2 font-semibold text-alabaster-100"
          >
            <SplitWords
              segments={[
                { text: "Planos." },
                {
                  text: "Contínuo, não trimestral.",
                  className: "font-serif font-semibold italic text-ember-hot",
                },
              ]}
            />
          </h2>
          <p className="mt-5 max-w-2xl text-pretty text-base leading-relaxed text-alabaster-300">
            A diferença entre os planos não é a qualidade do achado. É quanta
            superfície fica vigiada, com que frequência e por quanto tempo a
            prova fica disponível.
          </p>
        </Reveal>

        <div className="mt-10 grid gap-4 lg:grid-cols-3">
          {PLANS.map((plan, index) => (
            <Reveal key={plan.code} as="div" delay={index * 0.08}>
              <PointerGlow className="h-full rounded-xl">
              <article
                className={`relative isolate flex h-full flex-col overflow-hidden rounded-xl border bg-void-900/80 p-6 transition-[transform,border-color] duration-(--motion-dur-hover) ease-out hover-fine:-translate-y-1 ${
                  plan.featured ? "beam border-ember/50" : "border-void-700 hover-fine:border-void-600"
                }`}
              >
                {plan.featured ? (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 -z-10 surface-heat"
                  />
                ) : null}

                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-mono text-[11px] uppercase tracking-[0.18em] text-alabaster-300">
                    {plan.name}
                  </h3>
                  {plan.featured ? (
                    <span className="shrink-0 rounded-sm border border-ember/40 bg-ember/10 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.12em] text-ember-hot">
                      recomendado
                    </span>
                  ) : null}
                </div>

                <p className="mt-4 min-h-[2.75rem] text-sm leading-relaxed text-alabaster-300">
                  {plan.pitch}
                </p>

                <p className="mt-6 flex items-baseline gap-1.5">
                  <CountTo
                    value={plan.price}
                    prefix="R$ "
                    delay={0.15 + index * 0.1}
                    className="text-[28px] font-semibold leading-none tracking-[-0.02em] text-alabaster-100"
                  />
                  <span className="text-xs text-alabaster-400">/mês</span>
                </p>

                <ul className="mt-6 flex flex-col gap-2.5 border-t border-void-700 pt-5 text-sm text-alabaster-300">
                  {[plan.targets, plan.cadence, plan.retention, plan.artifact].map(
                    (item, i) => (
                      <li key={item} className="flex items-start gap-2.5">
                        <AnimatedIcon
                          name={FEATURE_ICON[i] ?? "document"}
                          delay={200 + index * 120 + i * 110}
                          className="mt-[0.1em] size-[18px] shrink-0 text-ember-hot"
                        />
                        <span>{item}</span>
                      </li>
                    ),
                  )}
                </ul>

                <div className="mt-auto pt-6">
                  <Magnetic className="block">
                    <Link
                      href="/#pedido"
                      className={`inline-flex h-11 w-full items-center justify-center rounded-md text-sm font-medium transition-[transform,background-color,border-color,color] duration-(--motion-dur-hover) ease-out hover-fine:-translate-y-px sm:h-10 ${
                        plan.featured
                          ? "glare border border-ember bg-ember text-on-ember"
                          : "border border-void-600 bg-void-850 text-alabaster-100 hover-fine:border-ember/40 hover-fine:text-ember-hot"
                      }`}
                    >
                      {plan.cta}
                    </Link>
                  </Magnetic>
                </div>
              </article>
              </PointerGlow>
            </Reveal>
          ))}
        </div>

        <p className="mt-6 font-mono text-[10px] leading-relaxed tracking-[0.02em] text-alabaster-400">
          Valores em BRL, por mês, sem impostos. Sem checkout nesta página: o
          contrato define alvos, janela de resposta e SLA.
        </p>
      </div>
    </section>
  );
}
