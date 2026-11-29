"use client";

import { useEffect, useRef } from "react";

export interface AsciiFieldProps {
  className?: string;
}

const RAMP = " .:-=+*#%@";
const RAMP_COUNT = RAMP.length;
const DIRS = "|/-\\_";
const DIR_COUNT = DIRS.length;
const ATLAS_COLS = RAMP_COUNT + DIR_COUNT;
const ATLAS_ROWS = 6; // 0: line, 1: text-dim, 2: text, 3: blood, 4: ember, 5: ember-hot
const DIR_FOR_SECTOR = [2, 3, 0, 1]; // sector 0:"-" 1:"\" 2:"|" 3:"/"
const TAU = Math.PI * 2;

const CELL_CSS_W = 7;
const CELL_CSS_H = 10;
const POINTER_RADIUS_PX = 120;
const ENERGY_TAU_SEC = 0.25;
const STATIC_TIME_SEC = 1.4;
const BURST_LIFE_SEC = 0.62;
const FIELD_EDGE = 1.24;

interface FieldBuffers {
  cols: number;
  rows: number;
  count: number;
  cellPxW: number;
  cellPxH: number;
  padX: number;
  padY: number;
  canvasPxW: number;
  canvasPxH: number;
  dpr: number;
  radiusCss: number;
  stepX: number;
  stepY: number;
  // Precomputed normalized coords & polar geometry (zero per-frame alloc)
  nx: Float32Array;
  ny: Float32Array;
  dist: Float32Array;
  angle: Float32Array;
  sphereZ: Float32Array;
  inSphere: Uint8Array;
  energy: Float32Array;
  atlas: HTMLCanvasElement;
}

function readTokenColor(styles: CSSStyleDeclaration, names: string[], fallback: string): string {
  for (let i = 0; i < names.length; i++) {
    const name = names[i];
    if (!name) continue;
    const value = styles.getPropertyValue(name).trim();
    if (value) return value;
  }
  return fallback;
}

/**
 * Pre-renders the chromatic ASCII sprite sheet in device pixels.
 * Columns 0..9 are the luminance ramp, 10..14 the directional glyphs.
 * Every colour comes from a CSS custom property, never from a literal.
 */
function buildAtlas(cellPxW: number, cellPxH: number): HTMLCanvasElement {
  const atlas = document.createElement("canvas");
  atlas.width = ATLAS_COLS * cellPxW;
  atlas.height = ATLAS_ROWS * cellPxH;
  const ctx = atlas.getContext("2d");
  if (!ctx) return atlas;

  const styles = getComputedStyle(document.documentElement);
  const cLine = readTokenColor(styles, ["--color-line"], "CanvasText");
  const cDim = readTokenColor(styles, ["--color-text-dim"], "CanvasText");
  const cText = readTokenColor(styles, ["--color-text"], "CanvasText");
  const cBlood = readTokenColor(styles, ["--color-blood", "--color-crit", "--color-text-dim"], "CanvasText");
  const cEmber = readTokenColor(styles, ["--color-ember", "--color-volt"], "CanvasText");
  const cHot = readTokenColor(
    styles,
    ["--color-ember-hot", "--color-high", "--color-ember", "--color-volt"],
    "CanvasText",
  );

  // Graphite -> ember-hot ramp: structure, telemetry, body, depth, accent, heat.
  const rowColors = [cLine, cDim, cText, cBlood, cEmber, cHot];
  const rowAlphas = [0.9, 0.78, 0.92, 0.88, 0.96, 1];

  ctx.save();
  const fontSize = Math.max(9, Math.floor(cellPxH * 0.82));
  ctx.font = `500 ${fontSize}px ui-monospace, "IBM Plex Mono", "JetBrains Mono", monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const cy = cellPxH * 0.54;
  for (let row = 0; row < ATLAS_ROWS; row++) {
    ctx.fillStyle = rowColors[row] ?? cText;
    ctx.globalAlpha = rowAlphas[row] ?? 1;
    const rowY = row * cellPxH + cy;
    for (let g = 1; g < RAMP_COUNT; g++) {
      const ch = RAMP[g];
      if (!ch) continue;
      ctx.fillText(ch, g * cellPxW + cellPxW * 0.5, rowY);
    }
    for (let d = 0; d < DIR_COUNT; d++) {
      const ch = DIRS[d];
      if (!ch) continue;
      ctx.fillText(ch, (RAMP_COUNT + d) * cellPxW + cellPxW * 0.5, rowY);
    }
  }
  ctx.restore();
  return atlas;
}

function createBuffers(
  cols: number,
  rows: number,
  cssW: number,
  cssH: number,
  dpr: number,
  prevEnergy?: Float32Array,
): FieldBuffers {
  const canvasPxW = Math.max(cols * 4, Math.round(cssW * dpr));
  const canvasPxH = Math.max(rows * 7, Math.round(cssH * dpr));
  const cellPxW = Math.max(4, Math.floor(canvasPxW / cols));
  const cellPxH = Math.max(7, Math.floor(canvasPxH / rows));
  const padX = Math.floor((canvasPxW - cols * cellPxW) * 0.5);
  const padY = Math.floor((canvasPxH - rows * cellPxH) * 0.5);

  const count = cols * rows;
  const nx = new Float32Array(count);
  const ny = new Float32Array(count);
  const dist = new Float32Array(count);
  const angle = new Float32Array(count);
  const sphereZ = new Float32Array(count);
  const inSphere = new Uint8Array(count);
  const energy = new Float32Array(count);
  if (prevEnergy && prevEnergy.length === count) energy.set(prevEnergy);

  const halfC = cols * 0.5;
  const halfR = rows * 0.5;
  // Circular field in device pixels; normalized coords stay DPR-independent.
  const radiusPx = Math.min(cols * cellPxW, rows * cellPxH) * 0.4;
  const invR = 1 / Math.max(1, radiusPx);
  const stepX = cellPxW * invR;
  const stepY = cellPxH * invR;

  for (let r = 0; r < rows; r++) {
    const py = (r + 0.5 - halfR) * stepY;
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      const px = (c + 0.5 - halfC) * stepX;
      const d = Math.hypot(px, py);
      nx[idx] = px;
      ny[idx] = py;
      dist[idx] = d;
      const a = Math.atan2(py, px);
      angle[idx] = a < 0 ? a + TAU : a;
      if (d <= 0.78) {
        const u = d / 0.78;
        sphereZ[idx] = Math.sqrt(Math.max(0, 1 - u * u));
        inSphere[idx] = 1;
      }
    }
  }

  return {
    cols,
    rows,
    count,
    cellPxW,
    cellPxH,
    padX,
    padY,
    canvasPxW,
    canvasPxH,
    dpr,
    radiusCss: radiusPx / dpr,
    stepX,
    stepY,
    nx,
    ny,
    dist,
    angle,
    sphereZ,
    inSphere,
    energy,
    atlas: buildAtlas(cellPxW, cellPxH),
  };
}

export function AsciiField({ className = "" }: AsciiFieldProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;

    const styles = getComputedStyle(document.documentElement);
    const bgInk = readTokenColor(styles, ["--color-ink"], "Canvas");

    let buf: FieldBuffers | null = null;
    let lastMeasureKey = "";
    let lastSimSec = STATIC_TIME_SEC;

    // Pointer / keyboard attractor in normalized field coords.
    let hoverX = 0;
    let hoverY = 0;
    let hoverActive = false;
    let keyX = 0;
    let keyY = 0;
    let keyActive = false;
    let burstX = 0;
    let burstY = 0;
    let burstAt = -1;

    /**
     * Injects energy with a bounded 1/r^1.6 falloff:
     * E(r) = strength * (1 - r/R)^1.6, clamped to 0 outside R.
     * Only cells inside the pointer's bounding box are touched.
     */
    const injectAt = (b: FieldBuffers, px: number, py: number, radius: number, strength: number) => {
      const { cols, rows, nx, ny, energy, stepX, stepY } = b;
      const pc = px / stepX + cols * 0.5 - 0.5;
      const pr = py / stepY + rows * 0.5 - 0.5;
      const c0 = Math.max(0, Math.floor(pc - radius / stepX));
      const c1 = Math.min(cols - 1, Math.ceil(pc + radius / stepX));
      const r0 = Math.max(0, Math.floor(pr - radius / stepY));
      const r1 = Math.min(rows - 1, Math.ceil(pr + radius / stepY));
      const invR = 1 / radius;
      for (let r = r0; r <= r1; r++) {
        const rowBase = r * cols;
        for (let c = c0; c <= c1; c++) {
          const i = rowBase + c;
          const dx = nx[i]! - px;
          const dy = ny[i]! - py;
          const q = Math.sqrt(dx * dx + dy * dy) * invR;
          if (q >= 1) continue;
          const target = strength * Math.pow(1 - q, 1.6);
          if (target > energy[i]!) energy[i] = target;
        }
      }
    };

    /** Expanding click shockwave: a thin ring of heat travelling outward. */
    const injectRing = (
      b: FieldBuffers,
      px: number,
      py: number,
      radius: number,
      width: number,
      strength: number,
    ) => {
      const { cols, rows, nx, ny, energy, stepX, stepY } = b;
      const reach = radius + width;
      const pc = px / stepX + cols * 0.5 - 0.5;
      const pr = py / stepY + rows * 0.5 - 0.5;
      const c0 = Math.max(0, Math.floor(pc - reach / stepX));
      const c1 = Math.min(cols - 1, Math.ceil(pc + reach / stepX));
      const r0 = Math.max(0, Math.floor(pr - reach / stepY));
      const r1 = Math.min(rows - 1, Math.ceil(pr + reach / stepY));
      for (let r = r0; r <= r1; r++) {
        const rowBase = r * cols;
        for (let c = c0; c <= c1; c++) {
          const i = rowBase + c;
          const dx = nx[i]! - px;
          const dy = ny[i]! - py;
          const d = Math.sqrt(dx * dx + dy * dy);
          const band = Math.abs(d - radius);
          if (band >= width) continue;
          const target = strength * (1 - band / width);
          if (target > energy[i]!) energy[i] = target;
        }
      }
    };

    const measureAndSync = (): FieldBuffers | null => {
      const rect = canvas.getBoundingClientRect();
      const parentRect = canvas.parentElement?.getBoundingClientRect();
      const measuredW = rect.width > 16 ? rect.width : parentRect?.width ?? 0;
      const measuredH = rect.height > 16 ? rect.height : parentRect?.height ?? 0;
      if (measuredW <= 16 || measuredH <= 16) return buf;

      const dpr = Math.min(Math.max(1, window.devicePixelRatio || 1), 2);
      const cssW = Math.round(measuredW);
      const cssH = Math.round(measuredH);
      const cols = Math.max(40, Math.min(260, Math.round(cssW / CELL_CSS_W)));
      const rows = Math.max(20, Math.min(150, Math.round(cssH / CELL_CSS_H)));
      const key = `${cols}x${rows}@${dpr}`;
      if (buf && key === lastMeasureKey) return buf;

      lastMeasureKey = key;
      const nextBuf = createBuffers(cols, rows, cssW, cssH, dpr, buf?.energy);
      canvas.width = nextBuf.canvasPxW;
      canvas.height = nextBuf.canvasPxH;
      buf = nextBuf;
      return buf;
    };

    // Frame-time ring buffer, reported at <=4Hz only in development.
    const perfSamples = new Float32Array(240);
    const perfScratch = new Float32Array(240);
    let perfIdx = 0;
    let perfCount = 0;
    let lastPerfLog = 0;

    const renderFrame = (t: number) => {
      const b = buf ?? measureAndSync();
      if (!b) return;

      const t0 = performance.now();
      const dtSim = Math.min(0.1, Math.max(0, t - lastSimSec));
      lastSimSec = t;
      const decayEnergy = Math.exp(-dtSim / ENERGY_TAU_SEC);

      // Injection happens before the decay pass so the cursor holds a steady
      // plateau; on leave the same exponential drives the smooth cool-down.
      if (hoverActive) {
        injectAt(b, hoverX, hoverY, POINTER_RADIUS_PX / b.radiusCss, 1);
      }
      if (keyActive) {
        injectAt(b, keyX, keyY, (POINTER_RADIUS_PX * 0.85) / b.radiusCss, 0.94);
      }
      if (burstAt >= 0) {
        const age = t - burstAt;
        if (age >= BURST_LIFE_SEC) {
          burstAt = -1;
        } else {
          const fade = 1 - age / BURST_LIFE_SEC;
          injectAt(b, burstX, burstY, 0.17, 1.7 * fade);
          injectRing(b, burstX, burstY, 0.07 + age * 1.5, 0.035 + age * 0.05, 1.5 * fade);
        }
      }

      ctx.fillStyle = bgInk;
      ctx.fillRect(0, 0, b.canvasPxW, b.canvasPxH);

      const rot = t * 0.14;
      const ringPhase = rot * 2.4;
      const breathe = 0.9 + 0.1 * Math.sin(t * 0.62);
      const corePulse = 0.7 + 0.3 * Math.sin(t * 1.9);
      const lx = Math.cos(t * 0.19) * 0.52;
      const ly = Math.sin(t * 0.15) * 0.38 - 0.3;
      const lz = 0.76;

      const {
        cols,
        rows,
        count,
        nx,
        ny,
        dist,
        angle,
        sphereZ,
        inSphere,
        energy,
        cellPxW,
        cellPxH,
        padX,
        padY,
        atlas,
      } = b;

      for (let i = 0; i < count; i++) {
        const e = energy[i]! * decayEnergy;
        energy[i] = e;

        const d = dist[i]!;
        if (d > FIELD_EDGE) continue;

        const a = angle[i]!;
        const x = nx[i]!;
        const y = ny[i]!;
        let lum = 0;
        let row = 0;
        let glyphCol = -1;

        // Faint radial spokes keep the outer field alive between rings.
        if (d > 0.72) {
          const spoke = Math.abs(Math.sin(a * 16 + rot * 1.2));
          if (spoke < 0.035) {
            lum = 0.09 + 0.03 * (1 - d / FIELD_EDGE);
            row = 0;
          }
        }

        // Three concentric ring bands, each on its own slow harmonic.
        const r1 = 0.84 + 0.02 * Math.sin(5 * a + ringPhase);
        const band1 = Math.abs(d - r1);
        if (band1 < 0.026) {
          const l = (1 - band1 / 0.026) * (0.42 + 0.2 * (0.5 + 0.5 * Math.sin(5 * a + ringPhase)));
          if (l > lum) {
            lum = l;
            row = 1;
          }
        }
        const r2 = 1.0 + 0.028 * Math.sin(3 * a - ringPhase * 0.7);
        const band2 = Math.abs(d - r2);
        if (band2 < 0.032) {
          const l = (1 - band2 / 0.032) * (0.5 + 0.16 * (0.5 + 0.5 * Math.sin(3 * a - ringPhase)));
          if (l > lum) {
            lum = l;
            row = 3;
          }
        }
        const r3 = 1.15 + 0.018 * Math.sin(7 * a + ringPhase * 1.3);
        const band3 = Math.abs(d - r3);
        if (band3 < 0.02) {
          const l = (1 - band3 / 0.02) * 0.3;
          if (l > lum) {
            lum = l;
            row = 0;
          }
        }

        // Sphere: Lambertian body, rotating meridians, specular crest.
        if (inSphere[i]) {
          const nz = sphereZ[i]!;
          const nl = x * lx + y * ly + nz * lz;
          const diff = nl > 0 ? nl : 0;
          const lon = Math.atan2(x, nz + 0.001) + t * 0.22;
          const grid =
            Math.abs(Math.sin(lon * 5)) < 0.13 || Math.abs(Math.sin(y * 9)) < 0.12 ? 0.26 : 0;
          const base = 0.12 + diff * 0.46 + grid * 0.5;
          if (base > lum) {
            lum = base;
            row = diff > 0.5 ? 2 : 1;
          }
          if (nl > 0.8) {
            const spec = ((nl - 0.8) / 0.2) ** 2;
            if (spec > 0.08) {
              const sl = 0.5 + spec * 0.42;
              if (sl > lum) {
                lum = sl;
                row = 4;
              }
            }
          }
        }

        // Pulsing nucleus at the exact centre of the field.
        if (d < 0.17) {
          const core = (1 - d / 0.17) * corePulse * breathe;
          if (core > lum) {
            lum = core;
            row = core > 0.45 ? 5 : 4;
          }
        }

        // Pointer heat: rises in the ramp, takes ember chroma and turns the
        // glyph along the local energy gradient (vector field).
        if (e > 0.02) {
          const heat = e * (0.92 + 0.18 * Math.sin(t * 3.1 + a * 2));
          if (heat > lum) {
            lum = heat;
            row = e > 0.52 ? 5 : 4;
          } else {
            lum = Math.min(1, lum + heat * 0.55);
            if (e > 0.36 && row < 4) row = 4;
          }

          if (e > 0.2) {
            const c = i - ((i / cols) | 0) * cols;
            const eL = c > 0 ? energy[i - 1]! : e;
            const eR = c < cols - 1 ? energy[i + 1]! : e;
            const eU = i >= cols ? energy[i - cols]! : e;
            const eD = i < count - cols ? energy[i + cols]! : e;
            const gx = eR - eL;
            const gy = eD - eU;
            if (Math.abs(gx) + Math.abs(gy) > 0.02) {
              let lineAngle = Math.atan2(gy, gx) % Math.PI;
              if (lineAngle < 0) lineAngle += Math.PI;
              const sector = Math.round(lineAngle / (Math.PI / 4)) % 4;
              glyphCol = RAMP_COUNT + (DIR_FOR_SECTOR[sector] ?? 2);
              row = e > 0.55 ? 5 : 4;
            } else if (e > 0.3) {
              glyphCol = RAMP_COUNT + 4; // hot but isotropic: resting underscore
            }
          }
        }

        if (lum <= 0.07 && glyphCol < 0) continue;

        let col = glyphCol;
        if (col < 0) {
          let g = Math.floor(lum * (RAMP_COUNT - 1));
          if (g < 1) g = 1;
          if (g > RAMP_COUNT - 1) g = RAMP_COUNT - 1;
          col = g;
        }

        const r = (i / cols) | 0;
        const c = i - r * cols;
        ctx.drawImage(
          atlas,
          col * cellPxW,
          row * cellPxH,
          cellPxW,
          cellPxH,
          padX + c * cellPxW,
          padY + r * cellPxH,
          cellPxW,
          cellPxH,
        );
      }

      const frameMs = performance.now() - t0;
      perfSamples[perfIdx] = frameMs;
      perfIdx = (perfIdx + 1) % perfSamples.length;
      if (perfCount < perfSamples.length) perfCount++;

      if (process.env.NODE_ENV !== "production") {
        const nowMs = performance.now();
        if (nowMs - lastPerfLog >= 250) {
          lastPerfLog = nowMs;
          perfScratch.set(perfSamples.subarray(0, perfCount));
          perfScratch.subarray(0, perfCount).sort();
          const p95 = perfScratch[Math.min(perfCount - 1, Math.floor(perfCount * 0.95))] ?? 0;
          // eslint-disable-next-line no-console
          console.debug(
            `[ascii-field] p95 ${p95.toFixed(2)} ms/frame · ${cols}x${rows} células · dpr ${b.dpr}`,
          );
        }
      }
    };

    const mql = window.matchMedia("(prefers-reduced-motion: reduce)");
    let rafId = 0;
    let inView = true;
    let running = false;
    const startMs = performance.now();

    const tick = (now: number) => {
      if (!running) return;
      renderFrame(STATIC_TIME_SEC + (now - startMs) * 0.001);
      rafId = requestAnimationFrame(tick);
    };

    const syncLoop = () => {
      const shouldRun = !mql.matches && !document.hidden && inView;
      if (shouldRun && !running) {
        running = true;
        rafId = requestAnimationFrame(tick);
      } else if (!shouldRun && running) {
        running = false;
        cancelAnimationFrame(rafId);
      }
    };

    const toField = (clientX: number, clientY: number): boolean => {
      const b = buf;
      if (!b || b.radiusCss <= 1) return false;
      const rect = canvas.getBoundingClientRect();
      hoverX = (clientX - rect.left - rect.width * 0.5) / b.radiusCss;
      hoverY = (clientY - rect.top - rect.height * 0.5) / b.radiusCss;
      return true;
    };

    const onPointerMove = (event: PointerEvent) => {
      if (mql.matches) return;
      if (toField(event.clientX, event.clientY)) {
        hoverActive = true;
        keyActive = false;
      }
    };

    const onPointerLeave = () => {
      // No hard reset: the 0.25s exponential is the exit.
      hoverActive = false;
    };

    const onPointerDown = (event: PointerEvent) => {
      if (mql.matches) return;
      if (!toField(event.clientX, event.clientY)) return;
      hoverActive = true;
      keyActive = false;
      burstX = hoverX;
      burstY = hoverY;
      burstAt = lastSimSec;
      injectAt(buf ?? createBuffers(1, 1, 1, 1, 1), 0, 0, 0.0001, 0); // no-op guard if buf is null
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (mql.matches) return;
      const step = 0.07;
      let handled = true;
      if (event.key === "ArrowLeft") keyX -= step;
      else if (event.key === "ArrowRight") keyX += step;
      else if (event.key === "ArrowUp") keyY -= step;
      else if (event.key === "ArrowDown") keyY += step;
      else handled = false;
      if (!handled) return;
      event.preventDefault();
      keyX = Math.max(-1.1, Math.min(1.1, keyX));
      keyY = Math.max(-1.1, Math.min(1.1, keyY));
      hoverActive = false;
      keyActive = true;
    };

    const onBlur = () => {
      keyActive = false;
    };

    // Size from real layout geometry before the first draw.
    measureAndSync();
    renderFrame(STATIC_TIME_SEC);

    const resizeObserver = new ResizeObserver(() => {
      const prev = buf;
      const next = measureAndSync();
      if (next && next !== prev && !running) {
        renderFrame(lastSimSec);
      }
    });
    resizeObserver.observe(canvas.parentElement ?? canvas);

    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        inView = entry.isIntersecting;
        syncLoop();
      },
      { threshold: 0.05 },
    );
    intersectionObserver.observe(canvas);

    const onVisibility = () => syncLoop();
    const onMotionChange = () => {
      if (mql.matches) {
        hoverActive = false;
        keyActive = false;
        renderFrame(STATIC_TIME_SEC);
      }
      syncLoop();
    };

    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerleave", onPointerLeave);
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("keydown", onKeyDown);
    canvas.addEventListener("blur", onBlur);
    document.addEventListener("visibilitychange", onVisibility);
    mql.addEventListener("change", onMotionChange);
    syncLoop();

    return () => {
      running = false;
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("keydown", onKeyDown);
      canvas.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onVisibility);
      mql.removeEventListener("change", onMotionChange);
    };
  }, []);

  return (
    <div className={`relative min-h-64 w-full select-none ${className}`}>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        tabIndex={0}
        className="absolute inset-0 block h-full w-full cursor-crosshair bg-ink focus-visible:outline-2 focus-visible:outline-offset-2"
        style={{ outlineColor: "var(--color-ember)" }}
      />
      <p className="sr-only">
        Campo ASCII reativo: uma esfera de anéis concêntricos gira lentamente; o ponteiro aquece as
        células próximas, que sobem na rampa e se orientam pelo gradiente local, e o calor desvanece
        suavemente quando o ponteiro sai.
      </p>
    </div>
  );
}
