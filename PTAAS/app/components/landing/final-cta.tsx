"use client";

import Link from "next/link";
import { Magnetic, Reveal } from "@/components/landing/motion-primitives";
import { SplitWords } from "@/components/landing/motion-kit";
import { HalftoneField } from "@/components/halftone-field";

/** CTA final: âncora `#pedido` usada pelo nav e pelos planos. */
export function FinalCta() {
  return (
    <section
      id="pedido"
      aria-labelledby="pedido-title"
      className="landing-section relative overflow-hidden border-t border-void-700/60 px-5 sm:px-6"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 surface-heat opacity-80"
      />
      <div aria-hidden="true" className="cta-halftone pointer-events-none absolute inset-0">
        <HalftoneField className="absolute inset-0" />
      </div>
      <div aria-hidden="true" className="radar-rings">
        <span />
        <span />
        <span />
      </div>
      <div className="relative mx-auto max-w-2xl text-center">
        <Reveal>
          <h2
            id="pedido-title"
            className="text-balance text-h2 font-semibold text-alabaster-100"
          >
            <SplitWords
              segments={[
                { text: "Comece pela posse." },
                {
                  text: "O resto é prova.",
                  className: "font-serif font-semibold italic text-ember-hot",
                },
              ]}
            />
          </h2>
          <p className="mx-auto mt-5 max-w-xl text-pretty text-base leading-relaxed text-alabaster-300">
            Aponte um domínio, confirme a posse e receba a primeira varredura com
            evidência. Sem agente instalado, sem cartão.
          </p>
        </Reveal>

        <Reveal delay={0.1}>
          <div className="mt-8 flex flex-col items-center gap-4">
            <Magnetic className="inline-flex">
              <Link
                href="/registro"
                className="glare inline-flex h-12 items-center justify-center rounded-md border border-ember bg-ember px-7 text-sm font-medium text-on-ember transition-transform duration-(--motion-dur-hover) ease-out hover-fine:-translate-y-px active:translate-y-0"
              >
                Pedir varredura
              </Link>
            </Magnetic>
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-alabaster-400">
              só superfícies com posse comprovada
            </p>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
