"use client";

import { motion, useReducedMotion } from "motion/react";

/** Lista do que fica de fora: o risco é desenhado item a item ao entrar na tela. */
export function StrikeList({ items }: { items: readonly string[] }) {
  const reduced = useReducedMotion();
  return (
    <ul className="mt-3 border-t border-void-700">
      {items.map((item, index) => (
        <li key={item} className="border-b border-void-700 py-3 text-[15px] leading-relaxed text-alabaster-400">
          <span className="relative">
            {item}
            <motion.span
              aria-hidden="true"
              className="absolute inset-x-0 top-[55%] h-px origin-left bg-alabaster-400"
              initial={reduced ? false : { scaleX: 0 }}
              whileInView={{ scaleX: 1 }}
              viewport={{ once: true, margin: "0px 0px -20% 0px" }}
              transition={{ duration: 0.5, delay: 0.25 + index * 0.12, ease: [0.23, 1, 0.32, 1] }}
            />
          </span>
          <span className="sr-only"> (fora do escopo)</span>
        </li>
      ))}
    </ul>
  );
}
