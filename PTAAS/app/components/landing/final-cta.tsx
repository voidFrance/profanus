import Link from "next/link";
import { HeroBeams } from "@/components/landing/hero-beams";

/** Fecho: uma frase, uma ação. Rima com o topo: os mesmos feixes de brasa. */
export function FinalCta() {
  return (
    <section
      id="pedido"
      aria-labelledby="pedido-title"
      className="relative isolate overflow-hidden px-5 py-40 sm:px-6"
    >
      <HeroBeams />
      <div className="mx-auto flex max-w-[1180px] flex-col items-center gap-8 text-center">
        <div>
          <h2
            id="pedido-title"
            className="max-w-4xl text-balance font-display text-[clamp(2.6rem,6.4vw,5.5rem)] font-semibold leading-[0.98] tracking-[-0.05em] text-alabaster-100"
          >
            Comece pelo <span className="text-ember">seu domínio.</span>
          </h2>
          <p className="mx-auto mt-5 max-w-[52ch] text-pretty text-[17px] leading-relaxed text-alabaster-300">
            Aponte um domínio, publique o registro de posse e receba a primeira
            varredura com evidência. Sem agente instalado e sem cartão.
          </p>
        </div>
        <Link
          href="/registro"
          className="inline-flex h-12 shrink-0 items-center justify-center rounded-full bg-alabaster-100 px-7 text-[15px] font-medium text-void-950 transition-transform duration-(--motion-dur-2) ease-out hover-fine:-translate-y-px"
        >
          Pedir varredura
        </Link>
      </div>
    </section>
  );
}
