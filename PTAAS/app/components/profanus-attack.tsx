"use client";

import { useEffect, useRef } from "react";
import { mountProfanusAttack } from "./profanus-attack-engine";

/**
 * Cena ASCII: o invasor ataca, o Profanus sai da sombra dele, bloqueia e
 * entrega o relatório. Clicar recomeça. O tamanho vem do `className`.
 */
export function ProfanusAttack({ className = "h-[480px] w-full" }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!ref.current) return;
    return mountProfanusAttack(ref.current);
  }, []);

  return (
    <canvas
      ref={ref}
      role="img"
      aria-label="Animação: um invasor tenta forçar o login de um sistema; o Profanus, escondido na sombra dele, salta, bloqueia o ataque com um escudo e entrega um relatório com a prova do bloqueio."
      className={`block cursor-pointer font-mono ${className}`}
    />
  );
}
