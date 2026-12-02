"use client";

import { useEffect, useState } from "react";
import Ferrofluid from "@/components/fx/ferrofluid/Ferrofluid";
import { readToken } from "@/components/webgl/webgl-gate";
import { useDeviceTier } from "@/lib/device";

type Look = { colors: string[]; light: boolean };

/**
 * Fundo da hero: ferrofluido iluminado por ember (luz principal e laterais) e
 * a tinta do tema como preenchimento. Tokens lidos depois de montar;
 * até lá fica o fundo liso. O cursor é um ímã e o clique emite um pulso
 * (ambos ouvem `window`, por isso o contentor não captura ponteiro).
 * Por tier: full = resolução nativa (até 2x); reduced (vídeo integrado,
 * toque, ≤4 núcleos) = 0.6x a 30fps; static (sem GPU, frames lentos,
 * movimento reduzido) = nenhum canvas, fica o fundo liso.
 */
export function HeroFerrofluid() {
  const tier = useDeviceTier();
  const [look, setLook] = useState<Look | null>(null);

  useEffect(() => {
    const light = document.querySelector(".theme-light") !== null;
    const ember = readToken("--color-ember", "#ec2f24");
    // alabaster-100 é a tinta do tema: escura no claro, creme no escuro — nunca some no papel.
    const fill = readToken("--color-alabaster-100", "#ede8e3");
    setLook({ colors: [ember, fill, ember], light });
  }, []);

  const reduced = tier === "reduced";

  return (
    <div aria-hidden="true" className="hero-ferrofluid pointer-events-none absolute inset-0 -z-10">
      {look && tier !== "static" && (
        <Ferrofluid
          colors={look.colors}
          lightMode={look.light}
          spikeHeight={1}
          sharpness={2.5}
          tilt={48}
          {...(reduced ? { dpr: 0.6 } : {})}
          maxFps={reduced ? 30 : 0}
          mouseInteraction
          clickPulse
        />
      )}
    </div>
  );
}
