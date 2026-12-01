"use client";

/**
 * Primitivas de movimento da landing: o reveal imprime da esquerda
 * (clip-path 240ms smooth). Reduced-motion: só opacidade.
 */

import type { ReactNode } from "react";
import { motion, type MotionProps } from "motion/react";
import { useReducedMotionSafe } from "@/lib/device";
import { DUR, EASE_SMOOTH } from "@/lib/motion";

/** Revelação on-scroll para hierarquia (títulos, linhas) — nunca molduras. */
export function Reveal({
  children,
  delay = 0,
  className,
  as = "div",
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
  as?: "div" | "li" | "section" | "h2" | "p";
}) {
  // SSR e hidratação renderizam o estado inicial animado; a preferência real
  // chega depois e acaba o reveal só por opacidade (clip-path sem animação).
  const reduced = useReducedMotionSafe();
  const Comp = motion[as];

  const revealProps: MotionProps = reduced
    ? {
        initial: { opacity: 0, clipPath: "inset(0 100% 0 0)" },
        animate: { opacity: 1, clipPath: "inset(0 0% 0 0)" },
        transition: { duration: DUR.hover, ease: EASE_SMOOTH, clipPath: { duration: 0 } },
      }
    : {
        initial: { opacity: 0, clipPath: "inset(0 100% 0 0)" },
        whileInView: { opacity: 1, clipPath: "inset(0 0% 0 0)" },
        viewport: { once: true, margin: "0px 0px 15% 0px" },
        transition: { duration: DUR.reveal, ease: EASE_SMOOTH, delay },
      };

  return (
    <Comp className={className} {...revealProps}>
      {children}
    </Comp>
  );
}
