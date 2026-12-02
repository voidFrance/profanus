"use client";

import { useEffect, useState } from "react";
import SplitFlapText from "@/components/fx/split-flap/SplitFlapText";

export interface WordmarkProps {
  className?: string | undefined;
  /** Largura aproximada em px; o tamanho da letra deriva dela. Padrão 168. */
  size?: number | undefined;
}

/**
 * Wordmark PROFANUS v3 — painel split-flap: oito placas em tinta (alabaster-100)
 * com letra em void-950, Chakra Petch 700. Vira uma vez por sessão; movimento
 * reduzido mostra a palavra direto. 8 placas × .78em + 7 vãos × .08em = 6.8em.
 * O span externo carrega `className` porque o CSS do componente não tem camada
 * e venceria utilitários como `hidden`.
 */
export function Wordmark({ className = "", size = 168 }: WordmarkProps) {
  const [playIntro, setPlayIntro] = useState(false);

  useEffect(() => {
    try {
      if (window.sessionStorage.getItem("profanus-wordmark-intro")) return;
      window.sessionStorage.setItem("profanus-wordmark-intro", "played");
    } catch {
      return;
    }

    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    setPlayIntro(true);
  }, []);

  return (
    <span className={className}>
      <SplitFlapText
        key={playIntro ? "intro" : "static"}
        text="PROFANUS"
        padTo={8}
        flipDuration={0.09}
        stagger={0.05}
        flipsPerChar={6}
        charset="alpha"
        tileColor="var(--color-alabaster-100)"
        textColor="var(--color-void-950)"
        tileRadius="0.12em"
        gap="0.08em"
        fontSize={Math.round((size / 6.8) * 10) / 10}
        intro={playIntro}
        depth={0.45}
        style={{ fontFamily: "var(--font-display)", verticalAlign: "middle" }}
      />
    </span>
  );
}
