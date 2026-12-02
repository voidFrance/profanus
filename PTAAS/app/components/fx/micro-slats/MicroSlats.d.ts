import type { CSSProperties, JSX } from "react";

export interface MicroSlatsProps {
  preset?: "swell" | "tide" | "storm" | "signal";
  color?: string;
  glintColor?: string;
  backgroundColor?: string;
  slatWidth?: number;
  slatHeight?: number;
  gap?: number;
  roundness?: number;
  scale?: number;
  speed?: number;
  direction?: number;
  chop?: number;
  stretch?: number;
  glint?: number;
  contrast?: number;
  perspective?: number;
  fog?: number;
  interactive?: boolean;
  cursorStrength?: number;
  cursorSize?: number;
  swirl?: number;
  trail?: number;
  lean?: number;
  intro?: boolean;
  introDuration?: number;
  paused?: boolean;
  /** Teto de resolução; omitido = devicePixelRatio (até 2x). Lido na montagem e a cada resize. */
  dpr?: number;
  /** Teto de fps; 0 = vsync. */
  maxFps?: number;
  className?: string;
  style?: CSSProperties;
}

declare function MicroSlats(props: MicroSlatsProps): JSX.Element;
export default MicroSlats;
