import { Reveal } from "@/components/landing/motion-primitives";

const STEPS = [
  {
    number: "01",
    title: "Provamos a posse",
    body: "Um registro TXT no domínio ou um arquivo em .well-known. Sem posse confirmada, nenhum pedido é enviado.",
  },
  {
    number: "02",
    title: "Testamos a superfície",
    body: "Rotas, autenticação, sessão, injeção e lógica, sempre em modo leitura e com taxa limitada.",
  },
  {
    number: "03",
    title: "Entregamos a prova",
    body: "Pedido, resposta, impacto, correção e hash em um .md. O mesmo achado pode ser reproduzido por outra pessoa.",
  },
] as const;

/** Como funciona: três passos em linguagem simples, sem códigos de fase. */
export function HowItWorks() {
  return (
    <section
      id="como-funciona"
      aria-labelledby="como-title"
      className="landing-section relative px-5 sm:px-6"
    >
      <div className="mx-auto max-w-[1180px]">
        <Reveal>
          <h2
            id="como-title"
            className="text-h2 font-semibold text-alabaster-100"
          >
            Como funciona.{" "}
            <span className="font-serif font-semibold italic text-ember-hot">
              Três passos.
            </span>
          </h2>
        </Reveal>

        <ol className="mt-12 grid gap-8 md:grid-cols-3 md:gap-10">
          {STEPS.map((step, index) => (
            <Reveal key={step.number} as="li" delay={index * 0.08}>
              <div className="border-t border-void-700 pt-5">
                <p className="font-mono text-[10px] tracking-[0.18em] text-ember">
                  {step.number}
                </p>
                <h3 className="mt-4 text-lg font-medium tracking-[-0.01em] text-alabaster-100">
                  {step.title}
                </h3>
                <p className="mt-2 max-w-sm text-[15px] leading-relaxed text-alabaster-300">
                  {step.body}
                </p>
              </div>
            </Reveal>
          ))}
        </ol>
      </div>
    </section>
  );
}
