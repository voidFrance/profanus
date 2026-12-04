import Link from "next/link";
import { MagnetSpark } from "@/components/fx/cta-motion";
import { SpecularEdge } from "@/components/fx/specular-edge";
import { Reveal } from "@/components/landing/motion-primitives";

/**
 * Pedido: o último empurrão antes do rodapé. Manchete com o resultado, os
 * passos que faltam e o mesmo CTA do herói. Âncora `#pedido` usada pelo nav e
 * pela página de preços.
 */
export function FinalCta() {
  return (
    <section
      id="pedido"
      aria-labelledby="pedido-title"
      className="landing-section relative scroll-mt-16 border-t border-void-700 px-4 md:px-5 lg:px-8"
    >
      <div className="mx-auto grid max-w-[1280px] gap-8 lg:grid-cols-12 lg:items-end lg:gap-6">
        <Reveal className="lg:col-span-7">
          <h2
            id="pedido-title"
            className="text-balance font-display text-h2 font-bold uppercase text-alabaster-100"
          >
            Veja o que um atacante acharia.
            <span className="block text-ember-text">Antes dele.</span>
          </h2>
          <p className="mt-5 max-w-[34rem] text-pretty text-body text-alabaster-300">
            Crie a conta, aponte o domínio e confirme a posse com um registro TXT: o
            pedido entra direto na fila do operador. Sem agente instalado, sem cartão.
          </p>
        </Reveal>

        <div className="flex flex-col items-start gap-4 lg:col-span-5 lg:items-end">
          <MagnetSpark>
            <Link
              href="/registro"
              className="cta-sheen group inline-flex h-11 w-fit items-center justify-center gap-2 bg-ember px-5 font-mono text-micro font-medium uppercase text-on-ember transition-colors duration-140 ease-smooth hover-fine:bg-ember-hot active:translate-y-px active:bg-blood active:text-alabaster-100"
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
          <p className="font-mono text-micro font-medium tabular-nums uppercase text-alabaster-400">
            a partir de R$ 99/mês · 5 alvos · relatório assinado
          </p>
        </div>
      </div>
    </section>
  );
}
