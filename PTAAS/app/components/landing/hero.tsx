import type { CSSProperties } from "react";
import Link from "next/link";
import { MagnetSpark } from "@/components/fx/cta-motion";
import { SpecularEdge } from "@/components/fx/specular-edge";
import { HeroHeadline } from "@/components/landing/hero-headline";
import { HeroSlats } from "@/components/fx/hero-slats";

/** Atraso da entrada CSS (`.hero-enter`, landing.css). */
const enter = (ms: number) => ({ style: { "--d": `${ms}ms` } as CSSProperties });

const STEPS = [
  {
    code: "01 PEDIDO",
    title: "Você aponta o domínio.",
    body: "Diz o que quer testar e escolhe o plano. Não há botão de atacar: o pedido entra na fila do operador.",
  },
  {
    code: "02 POSSE",
    title: "Prova que ele é seu.",
    body: "Um registro TXT no DNS confirma a posse. Sem ele, nenhuma varredura sai.",
  },
  {
    code: "03 PROVA",
    title: "Recebe cada falha com evidência.",
    body: "O operador roda a varredura. Cada achado volta com o pedido, a resposta, a correção e o hash que o sela.",
  },
] as const;

/**
 * Herói (componente de servidor): manchete em placas, subtítulo, um único CTA
 * e o preço de entrada; à direita (#como-funciona) os três passos — pedido,
 * posse, prova. As ilhas cliente são o mar de lâminas e a manchete split-flap.
 */
export function Hero() {
  return (
    <section
      aria-labelledby="hero-title"
      className="relative isolate px-4 pb-16 pt-28 md:px-5 lg:px-8 lg:pb-24 lg:pt-32"
    >
      <HeroSlats />

      {/* Grade exposta: réguas verticais. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 hidden lg:block">
        <div className="mx-auto grid h-full max-w-[1280px] grid-cols-4 border-x border-void-700/60">
          <span className="border-r border-void-700/60" />
          <span className="border-r border-void-700/60" />
          <span className="border-r border-void-700/60" />
          <span />
        </div>
      </div>

      <div className="relative mx-auto max-w-[1280px]">
        <div className="grid gap-5 lg:grid-cols-12 lg:gap-6">
          <div className="relative z-20 min-w-0 lg:col-start-1 lg:col-end-8 lg:row-start-1">
            <HeroHeadline />

            <p
              {...enter(260)}
              className="hero-enter mt-7 max-w-[34rem] text-pretty text-body text-alabaster-300"
            >
              Pentest operado: um operador testa o seu sistema como um atacante
              faria e entrega cada falha com prova, pronta para colar no ticket.
            </p>

            <p
              {...enter(290)}
              className="hero-enter mt-4 max-w-[34rem] font-mono text-micro font-medium uppercase tracking-[0.04em] text-alabaster-400"
            >
              modo leitura · taxa limitada · escopo por posse comprovada · sem achado, cobertura com hash
            </p>

            <div
              {...enter(320)}
              className="hero-enter mt-7"
            >
              <MagnetSpark>
                <Link
                  href="/registro"
                  className="relative isolate group inline-flex h-11 items-center justify-center gap-2 bg-ember px-5 font-mono text-micro font-medium uppercase text-on-ember transition-colors duration-140 ease-smooth hover-fine:bg-ember-hot active:translate-y-px active:bg-blood active:text-alabaster-100"
                >
                  <SpecularEdge />
                  <span className="relative z-[2] inline-flex items-center gap-2">
                    Quero meu pentest
                    <span
                      aria-hidden="true"
                      className="inline-block transition-transform duration-140 ease-snap group-hover-fine:translate-x-[2px] group-hover-fine:-translate-y-[2px]"
                    >
                      ↗
                    </span>
                  </span>
                </Link>
              </MagnetSpark>
            </div>

            <Link
              href="/#planos"
              {...enter(380)}
              className="hero-enter mt-6 inline-flex font-mono text-micro font-medium uppercase tabular-nums text-alabaster-400 underline-offset-[6px] hover-fine:text-alabaster-100 hover-fine:underline hover-fine:decoration-ember"
            >
              a partir de R$ 99/mês · anual com 2 meses grátis · enterprise sob consulta ↗
            </Link>
          </div>

          <div
            id="como-funciona"
            {...enter(180)}
            className="hero-enter relative z-10 scroll-mt-24 min-w-0 lg:col-start-8 lg:col-end-13 lg:row-start-1 lg:mt-2"
          >
            <ol
              aria-label="Como funciona"
              className="grid gap-px border border-void-700 bg-void-700"
            >
              {STEPS.map((step) => (
                <li key={step.code} className="bg-void-950 p-4 sm:p-5">
                  <p className="font-mono text-micro font-medium uppercase tabular-nums tracking-[0.08em] text-ember-text">
                    {step.code}
                  </p>
                  <p className="mt-2 font-mono text-h3 text-alabaster-100">{step.title}</p>
                  <p className="mt-2 text-pretty text-body text-alabaster-300">{step.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
}
