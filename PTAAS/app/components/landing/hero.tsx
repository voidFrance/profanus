import Link from "next/link";
import { FindingRecord } from "@/components/landing/finding-artifact";
import { ProofScene } from "@/components/landing/proof-scene";

/**
 * Topo: o que é, em uma frase; a evidência do achado sendo selada em 3D;
 * e o achado completo logo abaixo, com o mesmo hash.
 */
export function Hero() {
  return (
    <section
      aria-labelledby="hero-title"
      className="px-5 pb-20 pt-28 sm:px-6 sm:pb-28 lg:pt-32"
    >
      <div className="mx-auto w-full max-w-[1180px]">
        <div className="grid gap-6 lg:grid-cols-[1.15fr_1fr] lg:items-end lg:gap-16">
          <h1
            id="hero-title"
            className="text-balance font-display text-[clamp(2.4rem,5vw,4.25rem)] font-semibold leading-[1.02] tracking-[-0.03em] text-alabaster-100"
          >
            Pentest contínuo com a prova anexada.
          </h1>

          <div className="lg:pb-2">
            <p className="max-w-[34rem] text-pretty text-[17px] leading-relaxed text-alabaster-300">
              Testamos só os domínios que você comprova serem seus. Cada achado
              chega como o abaixo: o pedido, a resposta, o impacto, a correção e
              um hash para colar no ticket.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
              <Link
                href="/registro"
                className="inline-flex h-11 items-center justify-center rounded-md bg-ember px-5 text-sm font-medium text-on-ember transition-colors duration-(--motion-dur-2) ease-out hover-fine:bg-blood"
              >
                Pedir varredura
              </Link>
              <Link
                href="/#como-funciona"
                className="text-sm font-medium text-alabaster-300 underline decoration-void-600 underline-offset-[6px] transition-colors duration-(--motion-dur-2) ease-out hover-fine:text-alabaster-100 hover-fine:decoration-ember"
              >
                Como funciona
              </Link>
            </div>
          </div>
        </div>

        <div className="mt-12 sm:mt-14">
          <ProofScene />
        </div>

        <div className="mt-6">
          <FindingRecord />
        </div>
      </div>
    </section>
  );
}
