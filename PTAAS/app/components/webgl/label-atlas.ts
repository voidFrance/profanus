import { CanvasTexture, SRGBColorSpace } from "three";

export interface LabelLine {
  text: string;
  color: string;
  /** px no canvas de 1024 de largura */
  size: number;
  weight?: number;
}

/**
 * Desenha texto mono numa textura uma única vez (depois de document.fonts.ready),
 * para não pagar troika/SDF por quatro rótulos estáticos.
 */
export function makeLabelTexture(lines: LabelLine[], aspect: number): CanvasTexture {
  const w = 1024;
  const h = Math.round(w / aspect);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  const family = getComputedStyle(document.documentElement).getPropertyValue("--font-mono").trim() || "monospace";
  if (ctx) {
    ctx.textBaseline = "top";
    let y = 40;
    for (const line of lines) {
      ctx.font = `${line.weight ?? 500} ${line.size}px ${family}`;
      ctx.fillStyle = line.color;
      ctx.fillText(line.text, 56, y);
      y += line.size * 1.6;
    }
  }
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
