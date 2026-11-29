import Link from "next/link";
import { HeroBeams } from "@/components/landing/hero-beams";
import { HudFrame } from "@/components/landing/hud-frame";
import { ProofScene } from "@/components/landing/proof-scene";
import { WordSwap } from "@/components/landing/word-swap";

const WORDS = ["achado.", "endpoint.", "deploy.", "token."] as const;

/** Topo: título enorme sobre feixes de brasa; a selagem 3D logo abaixo. */
export function Hero() {
  return (
    <section aria-labelledby="hero-title" className="relative isolate overflow-hidden">
      <HeroBeams />
      <HudFrame />
      <div className="relative z-10 mx-auto flex min-h-[min(92svh,860px)] w-full max-w-[1180px] flex-col items-center justify-center px-5 pb-16 pt-32 text-center sm:px-6">
        <h1
          id="hero-title"
          aria-label="Pentest que prova cada achado."
          className="text-balance font-display text-[clamp(3rem,8.6vw,6.25rem)] font-semibold leading-[0.98] tracking-[-0.05em] text-alabaster-100"
        >
          Pentest que prova
          <br />
          cada <WordSwap words={WORDS} className="text-ember" />
        </h1>
        <p className="mt-6 max-w-[56ch] text-pretty text-[17px] leading-relaxed text-alabaster-300">
          Testamos só os domínios que você comprova serem seus. Cada achado chega
          com o pedido, a resposta, o impacto, a correção e um hash para o ticket.
        </p>
        <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/registro"
            className="inline-flex h-12 items-center justify-center rounded-full bg-alabaster-100 px-6 text-[15px] font-medium text-void-950 transition-transform duration-(--motion-dur-2) ease-out hover-fine:-translate-y-px"
          >
            Pedir varredura
          </Link>
          <a
            href="#exemplo"
            className="inline-flex h-12 items-center gap-3 rounded-full border border-void-600 bg-void-950/60 px-5 text-[14px] text-alabaster-300 transition-colors duration-(--motion-dur-2) ease-out hover-fine:border-alabaster-400 hover-fine:text-alabaster-100"
          >
            Cada achado traz
            <span className="flex gap-1.5 font-mono text-[12px]">
              <span className="rounded-full border border-void-600 px-2 py-0.5">pedido</span>
              <span className="rounded-full border border-void-600 px-2 py-0.5">resposta</span>
              <span className="rounded-full border border-ember/60 px-2 py-0.5 text-ember-hot">sha256</span>
            </span>
          </a>
        </div>
      </div>

      <div className="relative z-10 mx-auto w-full max-w-[1180px] px-5 pb-24 sm:px-6">
        <ProofScene />
      </div>
    </section>
  );
}
