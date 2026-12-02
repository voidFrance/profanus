"use client";

import { useEffect, useState } from "react";
import MicroSlats from "@/components/fx/micro-slats/MicroSlats";
import { readToken } from "@/components/webgl/webgl-gate";
import { useDeviceTier } from "@/lib/device";

type Look = { color: string; glint: string };

/**
 * Fundo da hero: mar de lâminas ember com crista na tinta do tema, fundo
 * transparente (a página aparece entre as lâminas). Tokens lidos depois de
 * montar; até lá fica o fundo liso. O cursor agita a água e o clique espirra
 * (ambos ouvem `window`, por isso o contentor não captura ponteiro).
 * Por tier: full = resolução nativa (até 2x); reduced (vídeo integrado,
 * toque, ≤4 núcleos) = 0.6x a 30fps; static (sem GPU, frames lentos,
 * movimento reduzido) = nenhum canvas, fica o fundo liso.
 */
export function HeroSlats() {
  const tier = useDeviceTier();
  const [look, setLook] = useState<Look | null>(null);

  useEffect(() => {
    // alabaster-100 é a tinta do tema: escura no claro, creme no escuro — nunca some no papel.
    setLook({
      color: readToken("--color-ember", "#ec2f24"),
      glint: readToken("--color-alabaster-100", "#ede8e3"),
    });
  }, []);

  const reduced = tier === "reduced";

  return (
    <div aria-hidden="true" className="hero-slats pointer-events-none absolute inset-0 -z-10">
      {look && tier !== "static" && (
        <MicroSlats
          key={tier}
          preset="swell"
          color={look.color}
          glintColor={look.glint}
          backgroundColor="transparent"
          slatWidth={10}
          slatHeight={25}
          gap={3}
          roundness={0.75}
          interactive
          cursorStrength={1}
          cursorSize={40}
          trail={1.4}
          {...(reduced ? { dpr: 0.6 } : {})}
          maxFps={reduced ? 30 : 0}
        />
      )}
    </div>
  );
}
