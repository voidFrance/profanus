"use client";

import type { ReactNode } from "react";
import { motion, useReducedMotion, type Transition } from "motion/react";

const LINE = "var(--color-void-600)";
const ACCENT = "var(--color-ember-hot)";

function Draw({
  d,
  delay = 0,
  accent = false,
  duration = 0.8,
}: {
  d: string;
  delay?: number;
  accent?: boolean;
  duration?: number;
}) {
  const reduced = useReducedMotion();
  const transition: Transition = { duration, delay, ease: [0.23, 1, 0.32, 1] };
  return (
    <motion.path
      d={d}
      fill="none"
      stroke={accent ? ACCENT : LINE}
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      initial={reduced ? false : { pathLength: 0, opacity: 0 }}
      whileInView={{ pathLength: 1, opacity: 1 }}
      viewport={{ once: true, margin: "0px 0px -15% 0px" }}
      transition={transition}
    />
  );
}

function Frame({ label, children }: { label: string; children: ReactNode }) {
  return (
    <svg viewBox="0 0 160 96" role="img" aria-label={label} className="h-auto w-full max-w-[180px]">
      {children}
    </svg>
  );
}

/** Domínio, registro de posse e a chave que libera o teste. */
export function DiagramOwnership() {
  return (
    <Frame label="Desenho: o domínio publica um registro e a posse é confirmada">
      <Draw d="M12 30h48a4 4 0 0 1 4 4v28a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4V34a4 4 0 0 1 4-4z" />
      <Draw d="M18 42h34M18 50h22" delay={0.2} />
      <Draw d="M64 48C80 48 86 48 104 48" delay={0.45} accent duration={0.6} />
      <Draw d="M124 48m-12 0a12 12 0 1 0 24 0a12 12 0 1 0-24 0" delay={0.8} />
      <Draw d="M118 48l4 4 8-9" delay={1.15} accent duration={0.4} />
    </Frame>
  );
}

/** Rotas do alvo; uma delas falha na varredura. */
export function DiagramScan() {
  return (
    <Frame label="Desenho: as rotas do sistema são testadas e uma delas falha">
      <Draw d="M12 48h26" />
      <Draw d="M38 48C52 48 50 22 66 22h30M38 48h58M38 48C52 48 50 74 66 74h30" delay={0.2} duration={1} />
      <Draw d="M100 22m-4 0a4 4 0 1 0 8 0a4 4 0 1 0-8 0M100 74m-4 0a4 4 0 1 0 8 0a4 4 0 1 0-8 0" delay={0.9} />
      <Draw d="M100 48m-4 0a4 4 0 1 0 8 0a4 4 0 1 0-8 0" delay={0.9} accent />
      <Draw d="M118 40l16 16M134 40l-16 16" delay={1.25} accent duration={0.4} />
    </Frame>
  );
}

/** O arquivo do achado com o selo do hash. */
export function DiagramProof() {
  const reduced = useReducedMotion();
  return (
    <Frame label="Desenho: o relatório recebe um selo com o hash">
      <Draw d="M42 10h50l18 18v58H42z" />
      <Draw d="M92 10v18h18" delay={0.3} duration={0.4} />
      <Draw d="M54 40h42M54 50h42M54 60h26" delay={0.5} />
      <motion.g
        initial={reduced ? false : { scale: 1.6, opacity: 0 }}
        whileInView={{ scale: 1, opacity: 1 }}
        viewport={{ once: true, margin: "0px 0px -15% 0px" }}
        transition={{ delay: 1.1, type: "spring", stiffness: 420, damping: 22 }}
        style={{ transformOrigin: "112px 72px" }}
      >
        <circle cx="112" cy="72" r="14" fill="var(--color-void-950)" stroke={ACCENT} strokeWidth={1.5} />
        <path d="M105 72l5 5 9-10" fill="none" stroke={ACCENT} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
      </motion.g>
    </Frame>
  );
}
