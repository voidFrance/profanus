"use client";

import { useRef } from "react";
import Link from "next/link";
import type { TargetAndTransition, Transition } from "motion/react";
import { motion, useInView, useReducedMotion, useScroll, useTransform } from "motion/react";
import { AsciiStage } from "@/components/ascii/ascii-stage";
import { Tilt3D } from "@/components/landing/tilt-3d";
import { ConsoleFrame } from "@/components/landing/console-frame";
import { Magnetic } from "@/components/landing/motion-primitives";
import { SplitWords } from "@/components/landing/motion-kit";
import { Icon } from "@/components/ui/icon";

const EASE_OUT = [0.23, 1, 0.32, 1] as const;
const ENTER: Transition = { duration: 0.7, ease: EASE_OUT };

function enter(
  reduced: boolean,
  delay: number,
  from: TargetAndTransition = { opacity: 0, y: 26 },
) {
  return {
    initial: from,
    animate: { opacity: 1, y: 0 },
    transition: reduced ? { duration: 0 } : { ...ENTER, delay },
  };
}

/**
 * Herói editorial: promessa à esquerda, produto visível à direita.
 * Esfera halftone reativa atrás do frame; o frame flutua devagar e faz
 * parallax com o scroll (só transform).
 */
export function Hero() {
  const reduced = useReducedMotion();
  const sectionRef = useRef<HTMLElement | null>(null);
  const floatRef = useRef<HTMLDivElement | null>(null);
  const floatInView = useInView(floatRef);
  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ["start start", "end start"],
  });
  const frameY = useTransform(scrollYProgress, [0, 1], [0, -52]);

  return (
    <section
      ref={sectionRef}
      aria-labelledby="hero-title"
      className="relative isolate overflow-hidden px-5 pt-32 sm:px-6 lg:pt-36"
      style={{ paddingBottom: "clamp(8rem, 10vw, 9rem)" }}
    >
      <div aria-hidden="true" className="hero-aura pointer-events-none absolute inset-0 -z-10" />

      <div className="mx-auto grid w-full max-w-[1180px] items-center gap-12 lg:grid-cols-[1.02fr_1fr] lg:gap-12">
        <div className="relative z-10">
          <h1
            id="hero-title"
            className="text-balance text-[length:clamp(2.5rem,4.6vw,4rem)] font-semibold leading-[0.98] tracking-[-0.035em] text-alabaster-100"
          >
            <SplitWords
              onView={false}
              lineBreaks
              stagger={0.07}
              segments={[
                { text: "A superfície muda." },
                {
                  text: "A prova acompanha.",
                  className:
                    "mt-1 pb-1 font-serif font-semibold italic tracking-[-0.02em] text-ember-hot",
                },
              ]}
            />
          </h1>

          <motion.p
            {...enter(Boolean(reduced), 0.45, { opacity: 0, y: 18 })}
            className="mt-6 max-w-[34rem] text-pretty text-base leading-relaxed text-alabaster-300"
          >
            Verificação contínua da superfície de ataque. Cada achado chega com o
            pedido, a resposta e o hash — pronto para colar no ticket.
          </motion.p>

          <motion.div
            {...enter(Boolean(reduced), 0.55, { opacity: 0, y: 18 })}
            className="mt-8 flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:gap-6"
          >
            <Magnetic className="inline-flex">
              <Link
                href="/#pedido"
                className="glare inline-flex h-12 items-center justify-center rounded-md border border-ember bg-ember px-6 text-sm font-medium text-on-ember transition-transform duration-(--motion-dur-hover) ease-out hover-fine:-translate-y-px active:translate-y-0"
              >
                Pedir varredura
              </Link>
            </Magnetic>
            <Link
              href="/#exemplo"
              className="group inline-flex h-12 items-center gap-2 text-sm text-alabaster-300 underline decoration-void-600 decoration-1 underline-offset-[6px] transition-colors duration-(--motion-dur-2) ease-out hover-fine:text-alabaster-100 hover-fine:decoration-ember"
            >
              Ver um relatório de exemplo
              <Icon
                name="arrow-right"
                className="size-3.5 transition-transform duration-(--motion-dur-2) ease-out group-hover-fine:translate-x-0.5"
              />
            </Link>
          </motion.div>

          <motion.p
            {...enter(Boolean(reduced), 0.7, { opacity: 0 })}
            className="mt-6 font-mono text-[10px] uppercase tracking-[0.16em] text-alabaster-400"
          >
            posse confirmada · somente leitura · prova com sha-256
          </motion.p>
        </div>

        <motion.div
          {...enter(Boolean(reduced), 0.18, { opacity: 0, y: 34 })}
          className="relative z-10 lg:justify-self-end"
        >
          <AsciiStage
            scene="orb"
            cell={10}
            scan={false}
            label="Orbe 3D em caracteres, a girar atrás da consola."
            className="hero-halftone -z-10"
          />
          <motion.div
            {...(reduced
              ? { style: { y: 0 } }
              : { style: { y: frameY } })}
            className="w-full max-w-[540px]"
          >
            <div
              ref={floatRef}
              className="console-float"
              data-paused={floatInView ? "false" : "true"}
            >
              <Tilt3D max={8}>
                <ConsoleFrame />
              </Tilt3D>
            </div>
            <p className="sr-only">
              Prévia da consola: doze alvos monitorados, um achado crítico e duas
              varreduras a correr. A lista mostra três alvos, com severidade
              crítica, alta e média.
            </p>
          </motion.div>
        </motion.div>
      </div>
    </section>
  );
}
