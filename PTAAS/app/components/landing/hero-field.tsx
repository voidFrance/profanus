"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { useDeviceTier, useLgViewport } from "@/lib/device";

const HeroFieldScene = dynamic(
  () => import("@/components/landing/hero-field-scene").then((m) => m.HeroFieldScene),
  { ssr: false, loading: () => null },
);

/** Pontos "falhados" do fallback estático: colunas/linhas da grelha de 14px. */
const HOT: ReadonlyArray<readonly [number, number]> = [
  [6, 3],
  [19, 5],
  [11, 8],
  [24, 9],
];

/** Estado final do campo, idêntico em tamanho e cor: SSR, sem JS, reduced-motion, sem WebGL2. */
function HeroFieldStatic({ hidden }: { hidden: boolean }) {
  return (
    <svg
      className="hero-field-static absolute inset-0 size-full"
      data-hidden={hidden ? "true" : "false"}
      focusable="false"
    >
      <defs>
        <pattern id="hero-field-dots" width="14" height="14" patternUnits="userSpaceOnUse">
          <circle cx="7" cy="7" r="0.9" fill="var(--color-alabaster-400)" fillOpacity="0.32" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#hero-field-dots)" />
      <line
        x1="0"
        x2="100%"
        y1="84.5"
        y2="84.5"
        stroke="var(--color-alabaster-400)"
        strokeOpacity="0.18"
        strokeWidth="1"
      />
      {HOT.map(([c, r]) => (
        <circle key={`${c}-${r}`} cx={c * 14 + 7} cy={r * 14 + 7} r="2" fill="var(--color-ember)" />
      ))}
    </svg>
  );
}

/**
 * Foco do herói: campo de amostragem em WebGL2 por cima do seu estado final
 * em SVG. A caixa tem tamanho fixo dado pelo pai (CLS 0); a cena só carrega
 * no tier full/reduced e o SVG sai por opacidade quando o 1.º frame existe.
 */
export function HeroField({ className = "" }: { className?: string }) {
  const tier = useDeviceTier();
  const lg = useLgViewport();
  const [ready, setReady] = useState(false);
  // O campo só é visível a partir de lg: abaixo disso nenhum contexto WebGL é criado.
  const live = tier !== "static" && lg;

  return (
    <div aria-hidden="true" className={`hero-field pointer-events-none ${className}`}>
      <HeroFieldStatic hidden={ready && live} />
      {live ? (
        <HeroFieldScene tier={tier} onReady={() => setReady(true)} onLost={() => setReady(false)} />
      ) : null}
    </div>
  );
}
