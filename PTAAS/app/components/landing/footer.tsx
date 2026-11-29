"use client";

import { useReducedSafe } from "@/components/landing/motion-kit";
import { useRef } from "react";
import Link from "next/link";
import { motion, useScroll, useTransform } from "motion/react";
import { Wordmark } from "@/components/brand/wordmark";

const LINKS = [
  { label: "Documentação", href: "/docs" },
  { label: "Preços", href: "/precos" },
  { label: "Entrar", href: "/login" },
] as const;

/**
 * Rodapé: marca, três caminhos, o aviso de escopo e o letreiro PROFANUS
 * gigante que sobe do chão à medida que o rodapé entra (só transform +
 * opacity). Reduced-motion: letreiro já pousado.
 */
export function Footer() {
  const ref = useRef<HTMLElement | null>(null);
  const reduced = useReducedSafe();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end end"] });
  const y = useTransform(scrollYProgress, [0, 1], ["55%", "8%"]);
  const opacity = useTransform(scrollYProgress, [0, 0.6, 1], [0, 0.6, 1]);

  return (
    <footer ref={ref} className="relative overflow-hidden border-t border-void-700 px-5 pt-10 sm:px-6">
      <div className="mx-auto flex max-w-[1180px] flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
        <Link
          href="/"
          aria-label="Profanus — início"
          className="inline-flex w-fit items-center"
        >
          <Wordmark size={112} />
        </Link>

        <nav aria-label="Rodapé" className="flex flex-wrap items-center gap-x-6 gap-y-2">
          {LINKS.map((link) => (
            <Link
              key={link.label}
              href={link.href}
              className="text-[13px] text-alabaster-400 transition-colors duration-(--motion-dur-2) ease-out hover-fine:text-alabaster-100"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <p className="font-mono text-[10px] leading-relaxed tracking-[0.04em] text-alabaster-400">
          © 2026 Profanus · verificação apenas com posse comprovada
        </p>
      </div>

      <div aria-hidden="true" className="mt-10 flex justify-center">
        <motion.p
          className="footer-giant whitespace-nowrap"
          style={reduced ? { y: "8%" } : { y, opacity }}
        >
          PROFANUS
        </motion.p>
      </div>
    </footer>
  );
}
