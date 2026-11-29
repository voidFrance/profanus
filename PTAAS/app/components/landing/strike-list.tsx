"use client";

import { motion } from "motion/react";

/**
 * Lista do que fica de fora: o risco é desenhado item a item ao entrar na tela.
 * Fundo em gradiente com box-decoration-break, para atravessar cada linha
 * quando o item quebra. Com menos movimento, o CSS força o estado final.
 */
export function StrikeList({ items }: { items: readonly string[] }) {
  return (
    <ul className="mt-3 border-t border-void-700">
      {items.map((item, index) => (
        <li key={item} className="border-b border-void-700 py-3 text-[15px] leading-relaxed text-alabaster-400">
          <motion.span
            className="strike bg-[linear-gradient(currentColor,currentColor)] bg-no-repeat bg-[position:0_55%] [box-decoration-break:clone] [-webkit-box-decoration-break:clone]"
            initial={{ backgroundSize: "0% 1px" }}
            whileInView={{ backgroundSize: "100% 1px" }}
            viewport={{ once: true, margin: "0px 0px -20% 0px" }}
            transition={{ duration: 0.5, delay: 0.25 + index * 0.12, ease: [0.23, 1, 0.32, 1] }}
          >
            {item}
          </motion.span>
          <span className="sr-only"> (fora do escopo)</span>
        </li>
      ))}
    </ul>
  );
}
