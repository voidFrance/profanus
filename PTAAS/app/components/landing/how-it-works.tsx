"use client";

import { useRef, useState } from "react";
import { motion, useMotionValueEvent, useScroll, useTransform } from "motion/react";
import { useReducedSafe } from "@/components/landing/motion-kit";
import { Frame } from "@/components/hud/frame";
import { SectionLabel } from "@/components/hud/section-label";
import { ProofLedger } from "./proof-ledger";
import { ProofStack3D } from "./proof-stack-3d";
import { WebGLGate } from "@/components/webgl/webgl-gate";

/**
 * "Como funciona" contado com o scroll: a secção fica presa ao ecrã e o
 * o .md da prova imprime-se à medida que se rola — posse → superfície →
 * pedido, resposta e hash que sela.
 * Reduced-motion: estado final num frame, sem fixação.
 */

const STEPS = [
  {
    code: "01 POSSE",
    title: "Primeiro, a posse.",
    body: "Um registro TXT em _profanus.loja.exemplo.com.br prova que o domínio é seu. Sem ele, nenhum pedido sai.",
  },
  {
    code: "02 SUPERFÍCIE",
    title: "Depois, a superfície.",
    body: "Cada rota descoberta é testada em modo leitura e com taxa limitada: autorização, sessão, injeção e lógica.",
  },
  {
    code: "03 PROVA",
    title: "No fim, a prova.",
    body: "O que se confirma vira um arquivo .md com pedido, resposta, correção e o hash que o sela.",
  },
] as const;

export function HowItWorks() {
  const reduced = useReducedSafe();
  const ref = useRef<HTMLElement | null>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const [step, setStep] = useState(0);
  useMotionValueEvent(scrollYProgress, "change", (v) => {
    const next = v < 0.33 ? 0 : v < 0.66 ? 1 : 2;
    setStep((prev) => (prev === next ? prev : next));
  });
  const progressBar = useTransform(scrollYProgress, [0, 1], [0, 1]);

  return (
    <section
      ref={ref}
      id="como-funciona"
      aria-labelledby="como-title"
      className={`relative border-t border-void-700 px-4 md:px-5 lg:px-8 ${reduced ? "landing-section" : "h-[300vh]"}`}
    >
      <div className={reduced ? "" : "sticky top-0 flex min-h-dvh items-center py-10 md:py-20"}>
        <div className="mx-auto w-full max-w-[1280px]">
          <div className="grid gap-5 lg:grid-cols-[11rem_minmax(0,1fr)] lg:gap-6">
            <SectionLabel index="04">Como funciona</SectionLabel>
            <h2 id="como-title" className="font-display text-h2 font-bold uppercase text-alabaster-100">
              Como funciona.
            </h2>
          </div>

          {/* faixa de 3 células; o trilho de 2px acompanha o scroll */}
          <div className="relative mt-5 border border-void-700 md:mt-8">
            <div aria-hidden="true" className="absolute inset-x-0 top-0 h-0.5 bg-void-700">
              <motion.div className="h-0.5 origin-left bg-ember" style={{ scaleX: reduced ? 1 : progressBar }} />
            </div>
            <ol className="grid gap-px bg-void-700 md:grid-cols-3">
              {STEPS.map((s, i) => {
                const active = reduced || i === step;
                return (
                  <li
                    key={s.title}
                    className={`hiw-step bg-void-950 sm:p-5 ${active ? "p-4 pt-5" : "px-4 py-3"}`}
                    data-active={active ? "true" : "false"}
                    aria-current={!reduced && i === step ? "step" : undefined}
                  >
                    <p className="font-mono text-micro font-medium uppercase tabular-nums text-ember-text">{s.code}</p>
                    <h3 className={`mt-2 font-mono text-h3 text-alabaster-100 ${active ? "" : "max-md:hidden"}`}>{s.title}</h3>
                    <p className={`mt-2 text-body text-alabaster-300 ${active ? "" : "max-md:hidden"}`}>{s.body}</p>
                  </li>
                );
              })}
            </ol>
          </div>

          <div className="mt-3 md:mt-5">
            <Frame crosshairs header="> PROVA_EM_CAMADAS" meta="//PEDIDO · RESPOSTA · SELO">
              <figure className="mx-auto p-3 sm:p-5" style={{ maxWidth: 640 }}>
                <div style={{ height: 380 }}>
                  <WebGLGate
                    className="h-full"
                    fallback={<ProofLedger p={scrollYProgress} step={step} reduced={reduced} />}
                    scene={(handle) => <ProofStack3D progress={scrollYProgress} reduced={reduced} {...handle} />}
                  />
                </div>
                <figcaption className="sr-only">Um achado só existe com posse, pedido, resposta e o hash que os sela.</figcaption>
              </figure>
            </Frame>
          </div>
        </div>
      </div>
    </section>
  );
}
