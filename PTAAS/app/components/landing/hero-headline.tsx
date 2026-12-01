"use client";

import { useEffect, useState } from "react";
import SplitFlapText from "@/components/fx/split-flap/SplitFlapText";

/** 900ms = --boot-count em landing.css; medido no tempo da página, como o BootCounter. */
const BOOT_MS = 900;

const LINES = ["A SUPERFÍCIE MUDA.", "A PROVA ACOMPANHA."] as const;

/** 18 placas por linha; letra = largura da coluna / 15.2 (18 × .78em + 17 × .06em ≈ 15.06em). */
const FLAP = {
  padTo: 18,
  flipDuration: 0.1,
  flipsPerChar: 7,
  tileRadius: "0.08em",
  gap: "0.06em",
  fontSize: "min(3.5rem, 100cqi / 15.2)",
  depth: 0.5,
  style: { fontFamily: "var(--font-display)" },
} as const;

/**
 * Manchete do herói como painel de partidas. O painel nasce em branco e só
 * vira quando a cortina de boot sobe, senão a cascata acontecia escondida.
 * Movimento reduzido: o componente troca as letras sem virar.
 */
export function HeroHeadline() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const id = window.setTimeout(() => setReady(true), Math.max(0, BOOT_MS - performance.now()));
    return () => window.clearTimeout(id);
  }, []);

  return (
    <h1 id="hero-title" aria-label={LINES.join(" ")} className="@container flex flex-col gap-[0.6cqi]">
      <SplitFlapText
        {...FLAP}
        text={ready ? LINES[0] : ""}
        stagger={0.03}
        tileColor="var(--color-alabaster-100)"
        textColor="var(--color-void-950)"
      />
      <SplitFlapText
        {...FLAP}
        text={ready ? LINES[1] : ""}
        stagger={0.035}
        tileColor="var(--color-ember)"
        textColor="var(--color-on-ember)"
      />
    </h1>
  );
}
