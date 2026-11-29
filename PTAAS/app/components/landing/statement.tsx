"use client";

import type { ReactNode } from "react";
import { motion } from "motion/react";
import { DEMO_FINDING } from "@/components/landing/finding-demo";
import { useEvidenceHash } from "@/components/landing/use-evidence-hash";

function Token({ children, delay, tone = "base" }: { children: ReactNode; delay: number; tone?: "base" | "ok" | "hot" }) {
  const color = tone === "ok" ? "text-ok" : tone === "hot" ? "text-ember-hot" : "text-alabaster-100";
  return (
    <motion.span
      className={`rm-final mx-1 inline-flex h-[1.3em] translate-y-[-0.08em] items-center gap-1.5 rounded-md border border-void-700 bg-void-900 px-2.5 align-middle font-mono text-[0.48em] font-normal tracking-normal ${color}`}
      initial={{ opacity: 0, scale: 0.9, filter: "blur(6px)" }}
      whileInView={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
      viewport={{ once: true, margin: "0px 0px -10% 0px" }}
      transition={{ duration: 0.7, delay, ease: [0.23, 1, 0.32, 1] }}
    >
      {children}
    </motion.span>
  );
}

/** A promessa inteira numa frase, com os artefatos reais embutidos no texto. */
export function Statement() {
  const hash = useEvidenceHash(DEMO_FINDING);
  return (
    <section aria-label="Resumo do serviço" className="px-5 py-24 sm:px-6 sm:py-32">
      <p className="mx-auto max-w-[1180px] text-pretty font-display text-[clamp(1.7rem,3.6vw,3rem)] font-medium leading-[1.28] tracking-[-0.03em] text-alabaster-100">
        O Profanus confirma que o domínio é seu
        <Token delay={0.1}>
          <span className="text-ember">$</span> dig TXT _profanus
          <span aria-hidden="true" className="tok-caret ml-0.5 inline-block h-[1em] w-[0.5em] bg-ember" />
        </Token>
        , testa a superfície só em leitura
        <Token delay={0.25} tone="ok">
          <span aria-hidden="true">✓</span>
          <span className="text-alabaster-100">GET /v1/tenants/:id</span>
        </Token>
        e entrega cada achado com a prova
        <Token delay={0.4} tone="hot">
          sha256 <span className="text-alabaster-100">{hash ? `${hash.slice(0, 8)}…` : "…"}</span>
        </Token>
        anexada.
      </p>
    </section>
  );
}
