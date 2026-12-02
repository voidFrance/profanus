"use client";

import { useEffect, useState } from "react";
import GradientASCII from "@/components/fx/gradient-ascii/GradientASCII";
import { readToken } from "@/components/webgl/webgl-gate";
import { useDeviceTier } from "@/lib/device";

type Palette = { colors: string[]; font: string };

/**
 * Fundo ASCII do ecrã de entrada. Cores e fonte vêm dos tokens do tema, lidos
 * depois de montar; até lá o fundo liso do shell fica. Movimento reduzido e
 * ausência de WebGL2 são tratados dentro do GradientASCII. Em máquina sem GPU
 * (tier "static") o fundo fica liso; em GPU integrada desenha a 0,6x e 30 fps.
 */
export function AuthBackdrop() {
  const [palette, setPalette] = useState<Palette | null>(null);
  const tier = useDeviceTier();
  const reduced = tier === "reduced";

  useEffect(() => {
    setPalette({
      colors: [
        readToken("--color-alabaster-400", "#675e5a"),
        readToken("--color-alabaster-300", "#4d4542"),
        readToken("--color-ember", "#cf2a20"),
      ],
      font: readToken("--font-mono", "ui-monospace, monospace"),
    });
  }, []);

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
      {palette && tier !== "static" && (
        <GradientASCII
          key={tier}
          {...(reduced ? { dpr: 0.6 } : {})}
          maxFps={reduced ? 30 : 0}
          lightMode
          shape="horizon"
          colors={palette.colors}
          fontFamily={palette.font}
          cellSize={16}
          density={0.85}
          glyphOpacity={0.72}
          gradientOpacity={0.4}
          glow={0.15}
          grain={0.04}
          flicker={0.15}
          speed={0.6}
          clickEffect="none"
        />
      )}
    </div>
  );
}
