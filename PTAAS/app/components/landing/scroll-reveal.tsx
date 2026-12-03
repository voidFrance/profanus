"use client";

import { motion, useScroll } from "motion/react";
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
