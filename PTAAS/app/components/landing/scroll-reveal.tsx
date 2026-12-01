"use client";

import { useRef } from "react";
import { motion, useScroll, useTransform, type MotionValue } from "motion/react";
import { useReducedSafe } from "@/components/landing/motion-kit";

/** Barra de leitura no topo: 2px de brasa que acompanha o scroll (omitida em reduced-motion). */
export function ScrollProgress() {
  const reduced = useReducedSafe();
  const { scrollYProgress } = useScroll();
  if (reduced) return null;
  return (
    <motion.div
      aria-hidden="true"
      className="fixed inset-x-0 top-0 z-[60] h-[2px] origin-left bg-ember"
      style={{ scaleX: scrollYProgress }}
    />
  );
}

function Word({ word, p, from, to }: { word: string; p: MotionValue<number>; from: number; to: number }) {
  const opacity = useTransform(p, [from, to], [0.4, 1]);
  return (
    <motion.span className="scroll-word" style={{ opacity }}>
      {word}{" "}
    </motion.span>
  );
}

/**
 * Frase que acende palavra a palavra à medida que se rola (só opacidade).
 * O texto completo está sempre no DOM: leitores de ecrã e reduced-motion
 * leem tudo aceso.
 */
export function ScrollStatement({ text }: { text: string }) {
  const reduced = useReducedSafe();
  const ref = useRef<HTMLParagraphElement | null>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.85", "end 0.45"] });
  const words = text.split(" ");
  return (
    <section aria-label="Princípio" className="border-t border-void-700 px-4 py-24 md:px-5 lg:px-8 lg:py-32">
      <p
        ref={ref}
        className="mx-auto max-w-[1280px] text-balance font-display text-h2 font-bold uppercase text-alabaster-100 lg:max-w-[calc(1280px*10/12)]"
      >
        {reduced
          ? text
          : words.map((w, i) => (
              <Word key={i} word={w} p={scrollYProgress} from={i / words.length} to={(i + 1) / words.length} />
            ))}
      </p>
    </section>
  );
}
