"use client";

import { useRef, useState } from "react";
import {
  motion,
  useMotionValueEvent,
  useScroll,
  useSpring,
} from "motion/react";
import { Reveal } from "@/components/landing/motion-primitives";
import { SplitWords, useReducedSafe } from "@/components/landing/motion-kit";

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

/** Glifos dos passos: traço simples, desenhados à mão (sem runtime). */
function StepGlyph({ index }: { index: number }) {
  const common = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.6,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  if (index === 0) {
    // chave + selo: posse
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5">
        <circle cx="8" cy="12" r="3.5" {...common} />
        <path d="M11.5 12H21M17 12v3M20 12v2" {...common} />
      </svg>
    );
  }
  if (index === 1) {
    // radar: varredura (o braço roda, SMIL, pára com o resto do SVG)
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5">
        <circle cx="12" cy="12" r="8.5" {...common} opacity=".45" />
        <circle cx="12" cy="12" r="4.5" {...common} opacity=".45" />
        <path d="M12 12L18 6" {...common}>
          <animateTransform
            attributeName="transform"
            type="rotate"
            from="0 12 12"
            to="360 12 12"
            dur="3s"
            repeatCount="indefinite"
          />
        </path>
      </svg>
    );
  }
  // documento com hash: prova
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5">
      <path d="M6 3h8l4 4v14H6z" {...common} />
      <path d="M9 12h6M9 15.5h6M10.5 9l-1 9M14.5 9l-1 9" {...common} opacity=".7" />
    </svg>
  );
}

/**
 * Como funciona: três passos em linguagem simples, sem códigos de fase.
 * Uma linha de brasa liga os passos e avança com o scroll; cada passo
 * acende quando a linha chega. Reduced-motion: linha cheia, tudo aceso.
 */
export function HowItWorks() {
  const reduced = useReducedSafe();
  const listRef = useRef<HTMLOListElement | null>(null);
  const { scrollYProgress } = useScroll({
    target: listRef,
    offset: ["start 85%", "end 55%"],
  });
  const progress = useSpring(scrollYProgress, { stiffness: 120, damping: 24, mass: 0.4 });
  const [lit, setLit] = useState(0);

  useMotionValueEvent(scrollYProgress, "change", (v) => {
    const next = v > 0.82 ? 3 : v > 0.42 ? 2 : v > 0.02 ? 1 : 0;
    setLit((prev) => (prev === next ? prev : next));
  });

  const litCount = reduced ? 3 : lit;

  return (
    <section
      id="como-funciona"
      aria-labelledby="como-title"
      className="landing-section relative px-5 sm:px-6"
    >
      <div className="mx-auto max-w-[1180px]">
        <h2 id="como-title" className="text-h2 font-semibold text-alabaster-100">
          <SplitWords
            segments={[
              { text: "Como funciona." },
              {
                text: "Três passos.",
                className: "font-serif font-semibold italic text-ember-hot",
              },
            ]}
          />
        </h2>

        <ol ref={listRef} className="relative mt-14 grid gap-10 md:grid-cols-3 md:gap-10">
          {/* Trilho: vertical em mobile, horizontal em desktop. */}
          <span
            aria-hidden="true"
            className="absolute left-[19px] top-0 h-full w-px bg-void-700 md:left-0 md:top-[19px] md:h-px md:w-full"
          />
          <motion.span
            aria-hidden="true"
            className="steps-track absolute left-[19px] top-0 hidden h-px w-full bg-gradient-to-r from-ember via-ember-hot to-ember md:top-[19px] md:block"
            style={reduced ? { scaleX: 1, left: 0 } : { scaleX: progress, left: 0 }}
          />
          <motion.span
            aria-hidden="true"
            className="absolute left-[19px] top-0 h-full w-px origin-top bg-gradient-to-b from-ember via-ember-hot to-ember md:hidden"
            style={reduced ? { scaleY: 1 } : { scaleY: progress }}
          />

          {STEPS.map((step, index) => {
            const on = index < litCount;
            return (
              <Reveal key={step.number} as="li" delay={index * 0.08} className="relative pl-14 md:pl-0">
                <span
                  className="step-node absolute left-0 top-0 flex size-10 items-center justify-center rounded-full border border-void-700 bg-void-900 text-alabaster-400 md:relative"
                  data-lit={on ? "true" : "false"}
                >
                  <StepGlyph index={index} />
                </span>
                <p
                  className={`font-mono text-[10px] tracking-[0.18em] transition-colors duration-(--motion-dur-4) md:mt-6 ${
                    on ? "text-ember" : "text-alabaster-400"
                  }`}
                >
                  {step.number}
                </p>
                <h3 className="mt-3 text-lg font-medium tracking-[-0.01em] text-alabaster-100">
                  {step.title}
                </h3>
                <p className="mt-2 max-w-sm text-[15px] leading-relaxed text-alabaster-300">
                  {step.body}
                </p>
              </Reveal>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
