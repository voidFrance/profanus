"use client";

import { useEffect, useState } from "react";
import Scanner from "@/components/fx/scanner/Scanner";
import { readToken } from "@/components/webgl/webgl-gate";

type Palette = { rest: string; lit: string; head: string };

/**
 * Fundo da hero: linhas em repouso no tom das réguas, a varredura acende em
 * ember. Tokens lidos depois de montar; até lá fica o fundo liso. Movimento
 * reduzido e ausência de WebGL2 são tratados dentro do Scanner.
 */
export function HeroScanner() {
  const [palette, setPalette] = useState<Palette | null>(null);

  useEffect(() => {
    setPalette({
      rest: readToken("--color-void-600", "#b8afa8"),
      lit: readToken("--color-ember", "#cf2a20"),
      head: readToken("--color-ember-hot", "#b3211a"),
    });
  }, []);

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
      {palette && (
        <Scanner
          lightMode
          color1={palette.rest}
          color2={palette.lit}
          color3={palette.head}
          speed={0.35}
          sweepSpeed={0.12}
          sweepWidth={1.8}
          trail={0.6}
          ripple={0.18}
          bandDensity={12}
          lineWidth={1.2}
          glow={0.5}
          colorSpread={0.3}
          vignette={0.35}
          scanlineIntensity={0.25}
          grainIntensity={0.03}
          opacity={0.9}
          mouseRadius={0.4}
          mouseStrength={0.5}
          clickEffect="none"
        />
      )}
    </div>
  );
}
