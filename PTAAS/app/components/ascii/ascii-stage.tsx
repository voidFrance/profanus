"use client";

import { useEffect, useRef } from "react";
import {
  HIT,
  prepareMorph,
  sceneSdf,
  sceneSpin,
  type SceneName,
} from "@/components/ascii/scenes";

/**
 * AsciiStage — motor ASCII vetorial do Profanus.
 *
 * Geometria: SDF 3D (ver scenes.ts) — vetorial, escala sem serrilhado.
 * Imagem: grade de glifos em canvas 2D, DPR-aware, a partir de um atlas
 * pré-renderizado (1 drawImage por célula visível, zero alocação/quadro).
 *
 * Responsivo de verdade:
 *  - a grade sai do tamanho do contêiner (ResizeObserver), não do ecrã;
 *  - qualidade adaptativa: se o quadro passar do orçamento, as células
 *    crescem (menos raios); se sobrar folga, voltam a encolher;
 *  - pausa fora do viewport e com o separador oculto;
 *  - prefers-reduced-motion: um único quadro, nítido, sem rAF.
 */

export interface AsciiStageProps {
  scene: SceneName;
  className?: string;
  /** Texto para leitores de ecrã (o canvas é aria-hidden). */
  label: string;
  /** Altura de célula base em px CSS; o motor ajusta à volta disto. */
  cell?: number;
  /** Luz e rotação seguem o ponteiro (só ponteiro fino). */
  interactive?: boolean;
  /** Faixa de varrimento horizontal em brasa. */
  scan?: boolean;
  /** Mede o custo por quadro (ms) — para gates de desempenho. */
  onFrame?: (ms: number, cols: number, rows: number) => void;
}

const RAMP = " .`,:;-=+*x%#@";
const DIRS = "-/|\\"; // tangente a 0°, 45°, 90°, 135°
const ATLAS_COLS = RAMP.length + DIRS.length + 1; // +1: "·" de fundo
const BG_GLYPH = ATLAS_COLS - 1;
/** Linhas de cor do atlas. */
const C_FAINT = 0;
const C_DIM = 1;
const C_MID = 2;
const C_HI = 3;
const C_BLOOD = 4;
const C_EMBER = 5;
const C_HOT = 6;
const ATLAS_ROWS = 7;

const MAX_STEPS = 36;
const HIT_EPS = 0.0025;
const BOUND_R = 1.32;
const CELL_ASPECT = 0.6; // largura/altura de um glifo mono
const FRAME_BUDGET_MS = 7;

function token(styles: CSSStyleDeclaration, name: string, fallback: string): string {
  return styles.getPropertyValue(name).trim() || fallback;
}

export function AsciiStage({
  scene,
  className = "",
  label,
  cell = 11,
  interactive = true,
  scan = true,
  onFrame,
}: AsciiStageProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onFrameRef = useRef(onFrame);
  onFrameRef.current = onFrame;

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const sdf = sceneSdf(scene);
    const isMorph = scene === "morph";

    // ---- estado (tudo pré-alocado, reaproveitado entre quadros) ----
    let cssW = 0;
    let cssH = 0;
    let dpr = 1;
    let q = cell; // tamanho de célula "de qualidade" (o adaptativo mexe aqui)
    let cellH = cell; // tamanho efetivo usado no desenho
    let cellW = cell * CELL_ASPECT;
    let cols = 0;
    let rows = 0;
    let gx = new Float32Array(0); // x em espaço do objeto, por coluna
    let gy = new Float32Array(0); // y em espaço do objeto, por linha
    let star = new Uint8Array(0); // fundo: 1 = ponto de poeira
    let atlas: HTMLCanvasElement | null = null;
    let glyphW = 0;
    let glyphH = 0;
    let scale = 1;

    // rotação (matriz 3×3 linha-maior) e luz, por quadro
    let m00 = 1, m01 = 0, m02 = 0, m10 = 0, m11 = 1, m12 = 0, m20 = 0, m21 = 0, m22 = 1;
    let lx = -0.45, ly = 0.55, lz = -0.7;
    let hx = 0, hy = 0, hz = 0;

    // ponteiro (normalizado -1..1) com mola
    let px = 0, py = 0, tpx = 0, tpy = 0;

    let t = 0;
    let last = 0;
    let raf = 0;
    let running = false;
    let visible = true;
    let avg = 0;
    let frames = 0;
    const baseCell = cell;

    // ---- atlas de glifos: RAMP + DIRS + "·" × 7 cores ----
    function buildAtlas() {
      const styles = getComputedStyle(document.documentElement);
      const colors = [
        token(styles, "--color-void-600", "#353542"),
        token(styles, "--color-alabaster-400", "#8e8e98"),
        token(styles, "--color-alabaster-300", "#a1a1aa"),
        token(styles, "--color-alabaster-100", "#f4f3ee"),
        token(styles, "--color-blood", "#b41612"),
        token(styles, "--color-ember", "#e0241f"),
        token(styles, "--color-ember-hot", "#ff7a45"),
      ];
      glyphW = Math.max(1, Math.round(cellW * dpr));
      glyphH = Math.max(1, Math.round(cellH * dpr));
      const a = document.createElement("canvas");
      a.width = glyphW * ATLAS_COLS;
      a.height = glyphH * ATLAS_ROWS;
      const g = a.getContext("2d");
      if (!g) return;
      const family = getComputedStyle(canvas!).fontFamily || "ui-monospace, monospace";
      g.font = `500 ${Math.round(cellH * 0.92 * dpr)}px ${family}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      const glyphs = RAMP + DIRS + "·";
      for (let r = 0; r < ATLAS_ROWS; r++) {
        g.fillStyle = colors[r] ?? "#fff";
        for (let c = 0; c < ATLAS_COLS; c++) {
          const ch = glyphs.charAt(c);
          if (ch === " ") continue;
          g.fillText(ch, c * glyphW + glyphW / 2, r * glyphH + glyphH / 2 + dpr * 0.5);
        }
      }
      atlas = a;
    }

    // ---- grade a partir do contêiner ----
    function layout() {
      const rect = wrap!.getBoundingClientRect();
      cssW = Math.max(1, rect.width);
      cssH = Math.max(1, rect.height);
      dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
      // Ecrãs pequenos: células um pouco maiores (legibilidade + custo).
      const minDim = Math.min(cssW, cssH);
      const ch = Math.max(7, minDim < 360 ? q + 1 : q);
      cellW = ch * CELL_ASPECT;
      cols = Math.max(8, Math.floor(cssW / cellW));
      rows = Math.max(6, Math.floor(cssH / ch));
      canvas!.width = Math.round(cssW * dpr);
      canvas!.height = Math.round(cssH * dpr);
      canvas!.style.width = `${cssW}px`;
      canvas!.style.height = `${cssH}px`;

      // Objeto cabe no menor lado com margem; unidades de objeto ~[-1.3, 1.3].
      scale = (minDim * 0.5) / 1.2;
      const offX = (cssW - cols * cellW) / 2;
      const offY = (cssH - rows * ch) / 2;
      gx = new Float32Array(cols);
      gy = new Float32Array(rows);
      for (let c = 0; c < cols; c++) gx[c] = (offX + (c + 0.5) * cellW - cssW / 2) / scale;
      for (let r = 0; r < rows; r++) gy[r] = -(offY + (r + 0.5) * ch - cssH / 2) / scale;
      star = new Uint8Array(cols * rows);
      for (let i = 0; i < star.length; i++) {
        // hash determinístico: poeira esparsa e estável entre quadros
        const h = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
        star[i] = h - Math.floor(h) < 0.028 ? 1 : 0;
      }
      cellH = ch;
      buildAtlas();
    }

    // SDF em espaço do mundo: aplica a rotação inversa ao ponto.
    function map(x: number, y: number, z: number): number {
      const ox = m00 * x + m10 * y + m20 * z;
      const oy = m01 * x + m11 * y + m21 * z;
      const oz = m02 * x + m12 * y + m22 * z;
      return sdf(ox, oy, oz, t);
    }

    function setFrameUniforms() {
      const spin = sceneSpin(scene, t);
      const yaw = spin.yaw + px * 0.55;
      const pitch = spin.pitch - py * 0.35;
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      // R = Rx(pitch) · Ry(yaw)
      m00 = cy; m01 = 0; m02 = sy;
      m10 = sp * sy; m11 = cp; m12 = -sp * cy;
      m20 = -cp * sy; m21 = sp; m22 = cp * cy;
      // luz: segue o ponteiro; meio vetor com a vista (0,0,-1)
      let ax = -0.45 + px * 0.5;
      let ay = 0.55 + py * 0.4;
      let az = -0.75;
      let n = Math.hypot(ax, ay, az);
      lx = ax / n; ly = ay / n; lz = az / n;
      ax = lx; ay = ly; az = lz - 1;
      n = Math.hypot(ax, ay, az);
      hx = ax / n; hy = ay / n; hz = az / n;
      if (isMorph) prepareMorph(t);
    }

    function draw() {
      const g = ctx!;
      const at = atlas;
      g.clearRect(0, 0, canvas!.width, canvas!.height);
      if (!at) return;
      setFrameUniforms();

      const ch = cellH;
      const cw = cellW;
      const offX = (cssW - cols * cw) / 2;
      const offY = (cssH - rows * ch) / 2;
      const scanY = scan ? Math.sin(t * 0.7) * 1.15 : 99;
      const twinkle = Math.floor(t * 2);
      const e = 0.004;

      for (let r = 0; r < rows; r++) {
        const y = gy[r] as number;
        const dyPx = Math.round((offY + r * ch) * dpr);
        for (let c = 0; c < cols; c++) {
          const x = gx[c] as number;
          const dxPx = Math.round((offX + c * cw) * dpr);
          const rr = x * x + y * y;

          let glyph = -1;
          let row = C_FAINT;

          if (rr < BOUND_R * BOUND_R) {
            // raio ortográfico ao longo de +z, só dentro da esfera limite
            const half = Math.sqrt(BOUND_R * BOUND_R - rr);
            let z = -half;
            let hit = false;
            for (let s = 0; s < MAX_STEPS; s++) {
              const d = map(x, y, z);
              if (d < HIT_EPS) {
                hit = true;
                break;
              }
              z += d * 0.85;
              if (z > half) break;
            }
            if (hit) {
              const mat = HIT.mat;
              // normal por tetraedro (4 avaliações)
              const k1 = map(x + e, y - e, z - e);
              const k2 = map(x - e, y - e, z + e);
              const k3 = map(x - e, y + e, z - e);
              const k4 = map(x + e, y + e, z + e);
              let nx = k1 - k2 - k3 + k4;
              let ny = -k1 - k2 + k3 + k4;
              let nz = -k1 + k2 - k3 + k4;
              const nl = Math.hypot(nx, ny, nz) || 1;
              nx /= nl; ny /= nl; nz /= nl;

              // luz "envolvente" (wrap): a sombra não cai a zero, fica legível
              const ndl = nx * lx + ny * ly + nz * lz;
              const diff = Math.max(0, (ndl + 0.3) / 1.3);
              const nh = Math.max(0, nx * hx + ny * hy + nz * hz);
              const n2 = nh * nh;
              const n4 = n2 * n2;
              const n8 = n4 * n4;
              const n16 = n8 * n8;
              const spec = n16 * n16; // ^32: brilho concentrado, não satura faces planas
              const facing = -nz; // 1 = de frente para a câmara
              const rim = 1 - Math.max(0, facing);
              // luz de ressalto em brasa, vinda de baixo (o calor do chão)
              const bounce = Math.max(0, -ny) * (1 - diff);
              // chave + preenchimento frontal (headlight) + especular
              const lum = 0.08 + diff * 0.58 + Math.max(0, facing) * 0.26 + spec * 0.6;

              if (rim > 0.84) {
                // contorno: glifo tangente à silhueta (perpendicular à normal)
                const ang = Math.atan2(ny, nx) + Math.PI / 2;
                const sector = ((Math.round(ang / (Math.PI / 4)) % 4) + 4) % 4;
                glyph = RAMP.length + sector;
                row = mat === 1 ? C_HOT : C_EMBER;
              } else {
                const li = Math.min(RAMP.length - 1, Math.max(1, Math.round(lum * (RAMP.length - 1))));
                glyph = li;
                if (mat === 1) row = lum > 0.58 ? C_HOT : lum > 0.28 ? C_EMBER : C_BLOOD;
                else if (spec > 0.55) row = C_HOT;
                else if (bounce > 0.42 && lum < 0.42) row = C_BLOOD;
                else row = lum > 0.68 ? C_HI : lum > 0.44 ? C_MID : lum > 0.24 ? C_DIM : C_FAINT;
              }
              // faixa de varrimento (radar) atravessa o objeto
              if (Math.abs(y - scanY) < 0.035) {
                row = C_HOT;
                glyph = Math.min(RAMP.length - 1, glyph < RAMP.length ? glyph + 3 : glyph);
              }
            }
          }

          if (glyph < 0) {
            const i = r * cols + c;
            if (star[i] === 1 && ((i + twinkle) & 7) !== 0) {
              glyph = BG_GLYPH;
              row = C_FAINT;
            } else continue;
          }

          g.drawImage(at, glyph * glyphW, row * glyphH, glyphW, glyphH, dxPx, dyPx, glyphW, glyphH);
        }
      }
    }

    function frame(now: number) {
      if (!running) return;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;
      t += dt;
      px += (tpx - px) * 0.08;
      py += (tpy - py) * 0.08;

      const t0 = performance.now();
      draw();
      const ms = performance.now() - t0;
      avg = frames === 0 ? ms : avg * 0.9 + ms * 0.1;
      frames++;
      onFrameRef.current?.(ms, cols, rows);

      // qualidade adaptativa (histerese para não oscilar)
      if (frames > 20 && frames % 15 === 0) {
        if (avg > FRAME_BUDGET_MS && q < baseCell + 8) {
          q += 1;
          layout();
          avg = 0;
          frames = 0;
        } else if (avg < FRAME_BUDGET_MS * 0.35 && q > baseCell) {
          q -= 1;
          layout();
          avg = 0;
          frames = 0;
        }
      }
      raf = requestAnimationFrame(frame);
    }

    function start() {
      if (running || reduced || !visible || document.hidden) return;
      running = true;
      last = 0;
      raf = requestAnimationFrame(frame);
    }

    function stop() {
      running = false;
      cancelAnimationFrame(raf);
    }

    function staticFrame() {
      t = 2.2; // um ângulo bonito, sempre o mesmo
      draw();
    }

    layout();
    // Primeiro quadro sempre desenhado: nada de cartão vazio ao rolar rápido.
    staticFrame();
    if (!reduced) {
      t = 0;
      start();
    }

    // fontes carregadas → atlas com a mono certa
    void document.fonts?.ready.then(() => {
      buildAtlas();
      draw();
    });

    // Redimensionar limpa o canvas: redesenha já, a correr ou não.
    const ro = new ResizeObserver(() => {
      layout();
      draw();
    });
    ro.observe(wrap);

    const io = new IntersectionObserver(
      (entries) => {
        visible = entries[0]?.isIntersecting ?? true;
        if (visible) start();
        else stop();
      },
      { rootMargin: "80px" },
    );
    io.observe(wrap);

    const onVis = () => (document.hidden ? stop() : start());
    document.addEventListener("visibilitychange", onVis);

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerType !== "mouse") return;
      const rect = wrap.getBoundingClientRect();
      tpx = Math.max(-1, Math.min(1, ((ev.clientX - rect.left) / rect.width) * 2 - 1));
      tpy = Math.max(-1, Math.min(1, -(((ev.clientY - rect.top) / rect.height) * 2 - 1)));
    };
    const onLeave = () => {
      tpx = 0;
      tpy = 0;
    };
    if (interactive && finePointer && !reduced) {
      window.addEventListener("pointermove", onMove, { passive: true });
      wrap.addEventListener("pointerleave", onLeave);
    }

    return () => {
      stop();
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pointermove", onMove);
      wrap.removeEventListener("pointerleave", onLeave);
    };
  }, [scene, cell, interactive, scan]);

  return (
    <div ref={wrapRef} className={`relative ${className}`}>
      <canvas ref={canvasRef} aria-hidden="true" className="absolute inset-0 block font-mono" />
      <p className="sr-only">{label}</p>
    </div>
  );
}
