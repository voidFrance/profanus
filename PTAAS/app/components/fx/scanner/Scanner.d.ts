import type { CSSProperties, JSX } from "react";

export interface ScannerProps {
  color1?: string;
  color2?: string;
  color3?: string;
  speed?: number;
  sweepSpeed?: number;
  sweepWidth?: number;
  trail?: number;
  reverse?: boolean;
  scale?: number;
  frequency?: number;
  ripple?: number;
  bandDensity?: number;
  lineWidth?: number;
  glow?: number;
  scanDirection?: "vertical" | "horizontal" | "diagonal";
  colorSpread?: number;
  brightness?: number;
  vignette?: number;
  scanline?: boolean;
  scanlineIntensity?: number;
  grain?: boolean;
  grainIntensity?: number;
  opacity?: number;
  mouseInteraction?: boolean;
  mouseMode?: "repel" | "attract";
  mouseRadius?: number;
  mouseStrength?: number;
  clickEffect?: "ping" | "none";
  intro?: boolean;
  lightMode?: boolean;
  dpr?: number;
  className?: string;
  style?: CSSProperties;
}

declare function Scanner(props: ScannerProps): JSX.Element;
export default Scanner;
