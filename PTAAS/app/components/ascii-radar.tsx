"use client";

import { useEffect, useRef } from "react";

export interface AsciiRadarProps {
  onFrame?: ((ms: number) => void) | undefined;
  cells?: number | undefined;
  className?: string | undefined;
}

const GLYPHS = " .,:;-~=+*#%@";
const GLYPH_COUNT = GLYPHS.length;
// Chromatic ramp graphite -> ember-hot: 0: line, 1: text-dim, 2: text, 3: blood, 4: ember, 5: ember-hot
const ATLAS_ROWS = 6;
const TAU = Math.PI * 2;
const SWEEP_SPEED = 1.15; // rad/s
const STATIC_TIME_SEC = 1.4;
// Pointer heat injection: radius in CSS px, energy falloff 1/r^1.6, decay tau ~0.25s
const POINTER_RADIUS_CSS = 90;
const POINTER_DECAY_RATE = 4; // 1/0.25s

interface RadarBuffers {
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
  // Precomputed normalized coords & polar geometry (zero per-frame alloc)
  nx: Float32Array;
  ny: Float32Array;
  dist: Float32Array;
  angle: Float32Array;
  sphereZ: Float32Array;
  inSphere: Uint8Array;
  trail: Float32Array;
  energy: Float32Array;
  cssW: number;
  atlas: HTMLCanvasElement;
}

function readTokenColor(styles: CSSStyleDeclaration, name: string, fallback: string): string {
  const v = styles.getPropertyValue(name).trim();
  return v || fallback;
}

/**
 * Pre-renders the 6-row chromatic ASCII glyph sprite sheet in device pixels
 * so per-frame drawing is a pure integer-aligned drawImage blit.
 */
function buildAtlas(cellPxW: number, cellPxH: number): HTMLCanvasElement {
  const atlas = document.createElement("canvas");
  atlas.width = GLYPH_COUNT * cellPxW;
  atlas.height = ATLAS_ROWS * cellPxH;
  const ctx = atlas.getContext("2d");
  if (!ctx) return atlas;

  const styles = getComputedStyle(document.documentElement);
  const cLine = readTokenColor(styles, "--color-line", "#2c1c1c");
  const cDim = readTokenColor(styles, "--color-text-dim", "#9c8a86");
  const cText = readTokenColor(styles, "--color-text", "#ece4e1");
  // Canonical ramp graphite -> ember-hot, read from CSS vars (canonical fallbacks only while globals.css pre-migration)
  const cBlood = readTokenColor(styles, "--color-blood", "#7a0d16");
  const cEmber = readTokenColor(styles, "--color-ember", "#e0241f");
  const cEmberHot = readTokenColor(styles, "--color-ember-hot", "#ff7a45");

  // 6 chroma rows: base structure (0..2), blood depth (3), ember heat (4), ember-hot glint/core (5)
  const rowColors = [cLine, cDim, cText, cBlood, cEmber, cEmberHot];
  const rowAlphas = [0.92, 0.78, 0.94, 0.82, 0.96, 1.0];

  ctx.save();
  const fontSize = Math.max(9, Math.floor(cellPxH * 0.86));
  ctx.font = `500 ${fontSize}px ui-monospace, "IBM Plex Mono", "JetBrains Mono", monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const cy = cellPxH * 0.54;
  for (let r = 0; r < ATLAS_ROWS; r++) {
    ctx.fillStyle = rowColors[r] ?? cText;
    ctx.globalAlpha = rowAlphas[r] ?? 1;
    const rowY = r * cellPxH + cy;
    for (let g = 1; g < GLYPH_COUNT; g++) {
      const ch = GLYPHS[g];
      if (!ch) continue;
      ctx.fillText(ch, g * cellPxW + cellPxW * 0.5, rowY);
    }
  }
  ctx.restore();
  return atlas;
}

function seedInitialTrail(dist: Float32Array, angle: Float32Array, trail: Float32Array, t: number): void {
  const sweep = (t * SWEEP_SPEED) % TAU;
  for (let i = 0; i < dist.length; i++) {
    if (dist[i]! > 1.18) continue;
    let da = sweep - angle[i]!;
    if (da < 0) da += TAU;
    // Exponential angular persistence over ~1.4 rad behind the sweep beam
    if (da < 1.6) {
      trail[i] = Math.max(trail[i]!, Math.exp(-da * 2.1));
    }
  }
}

function createBuffers(
  cols: number,
  rows: number,
  cssW: number,
  cssH: number,
  dpr: number,
  prevTrail?: Float32Array,
  prevEnergy?: Float32Array,
): RadarBuffers {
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
  const trail = prevTrail && prevTrail.length === count ? prevTrail : new Float32Array(count);
  const energy = prevEnergy && prevEnergy.length === count ? prevEnergy : new Float32Array(count);

  const halfC = cols * 0.5;
  const halfR = rows * 0.5;
  // Scale to true circular aspect using actual device-pixel cell dimensions
  const radiusPx = Math.min(cols * cellPxW, rows * cellPxH) * 0.4;
  const invR = 1 / Math.max(1, radiusPx);

  for (let r = 0; r < rows; r++) {
    const py = (r + 0.5 - halfR) * cellPxH * invR;
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      const px = (c + 0.5 - halfC) * cellPxW * invR;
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

  if (!prevTrail) {
    seedInitialTrail(dist, angle, trail, STATIC_TIME_SEC);
  }

  const atlas = buildAtlas(cellPxW, cellPxH);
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
    nx,
    ny,
    dist,
    angle,
    sphereZ,
    inSphere,
    trail,
    energy,
    cssW,
    atlas,
  };
}

export function AsciiRadar({ onFrame, cells = 120, className = "" }: AsciiRadarProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onFrameRef = useRef(onFrame);
  onFrameRef.current = onFrame;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;

    const cols = Math.max(60, Math.min(160, Math.round(cells)));
    const rows = Math.max(30, Math.round(cols * 0.5));
    const styles = getComputedStyle(document.documentElement);
    const bgInk = readTokenColor(styles, "--color-ink", "#060607");

    // 4 deterministic orbital target blips
    const blipAngles = [0.68, 2.15, 3.84, 5.12];
    const blipRadii = [0.54, 0.89, 0.63, 0.96];

    let buf: RadarBuffers | null = null;
    let lastMeasureKey = "";

    const measureAndSync = (): RadarBuffers | null => {
      const parentRect = canvas.parentElement?.getBoundingClientRect();
      const canvasRect = canvas.getBoundingClientRect();
      const measuredW = canvasRect.width > 16 ? canvasRect.width : parentRect?.width ?? 0;
      if (measuredW <= 16) return buf;

      const dpr = Math.min(Math.max(1, window.devicePixelRatio || 1), 2);
      const cssW = Math.max(280, Math.round(measuredW));
      const cssH = Math.max(180, Math.round((cssW / cols) * rows * 1.65));
      const key = `${cssW}x${cssH}@${dpr}`;
      if (buf && key === lastMeasureKey) return buf;

      lastMeasureKey = key;
      const nextBuf = createBuffers(cols, rows, cssW, cssH, dpr, buf?.trail, buf?.energy);
      canvas.width = nextBuf.canvasPxW;
      canvas.height = nextBuf.canvasPxH;
      canvas.style.width = "100%";
      canvas.style.height = `${cssH}px`;
      buf = nextBuf;
      return buf;
    };

    let lastSimSec = STATIC_TIME_SEC;
    let ptrActive = false;
    let ptrCssX = 0;
    let ptrCssY = 0;
    let energyAlive = false;

    const renderFrame = (t: number) => {
      const b = buf ?? measureAndSync();
      if (!b) return;

      const t0 = performance.now();
      const dtSim = Math.min(0.1, Math.max(0, t - lastSimSec));
      lastSimSec = t;
      const decay = dtSim > 0 ? Math.exp(-dtSim * 2.2) : 1;
      const energyDecay = dtSim > 0 ? Math.exp(-dtSim * POINTER_DECAY_RATE) : 1;

      ctx.fillStyle = bgInk;
      ctx.fillRect(0, 0, b.canvasPxW, b.canvasPxH);

      const sweep = (t * SWEEP_SPEED) % TAU;
      const corePulse = 0.72 + 0.28 * Math.sin(t * 2.8);
      const lx = Math.cos(t * 0.48) * 0.58;
      const ly = Math.sin(t * 0.36) * 0.44 - 0.32;
      const lz = 0.72;

      const {
        nx,
        ny,
        dist,
        angle,
        sphereZ,
        inSphere,
        trail,
        energy,
        cellPxW,
        cellPxH,
        padX,
        padY,
        atlas,
        count,
      } = b;

      // Decay pointer heat across the grid (tau ~0.25s), single flat pass, no alloc
      if (energyAlive) {
        let anyHeat = false;
        for (let i = 0; i < count; i++) {
          const e = energy[i]! * energyDecay;
          if (e > 0.004) {
            energy[i] = e;
            anyHeat = true;
          } else {
            energy[i] = 0;
          }
        }
        energyAlive = anyHeat || ptrActive;
      }

      // Inject pointer heat inside a bounded cell box: falloff 1/r^1.6, radius ~90 CSS px
      if (ptrActive && !mql.matches) {
        const scale = b.canvasPxW / b.cssW;
        const devX = ptrCssX * scale;
        const devY = ptrCssY * scale;
        const rrDev = POINTER_RADIUS_CSS * scale;
        const rrSq = rrDev * rrDev;
        const cPtr = (devX - b.padX) / b.cellPxW - 0.5;
        const rPtr = (devY - b.padY) / b.cellPxH - 0.5;
        const cMin = Math.max(0, Math.floor(cPtr - rrDev / b.cellPxW));
        const cMax = Math.min(cols - 1, Math.ceil(cPtr + rrDev / b.cellPxW));
        const rMin = Math.max(0, Math.floor(rPtr - rrDev / b.cellPxH));
        const rMax = Math.min(rows - 1, Math.ceil(rPtr + rrDev / b.cellPxH));
        energyAlive = true;

        for (let rr = rMin; rr <= rMax; rr++) {
          const dy = (rr + 0.5) * b.cellPxH - devY;
          const rowBase = rr * cols;
          for (let cc = cMin; cc <= cMax; cc++) {
            const dx = (cc + 0.5) * b.cellPxW - devX;
            const distSq = dx * dx + dy * dy;
            if (distSq > rrSq) continue;
            const dd = Math.sqrt(distSq);
            // 1/r^1.6 falloff tapered to zero at the edge, capped for discretion
            const f = Math.min(1, Math.pow(rrDev / Math.max(dd, 6), 1.6));
            const e = f * (1 - dd / rrDev) * 0.55;
            const idx = rowBase + cc;
            if (e > energy[idx]!) energy[idx] = e;
          }
        }
      }

      for (let i = 0; i < count; i++) {
        const d = dist[i]!;
        if (d > 1.24) continue;

        const a = angle[i]!;
        const x = nx[i]!;
        const y = ny[i]!;

        // Angular distance behind sweep beam [0..TAU)
        let da = sweep - a;
        if (da < 0) da += TAU;

        // Sweep beam + time-independent exponential decay trail
        const beamHit = da < 0.12 ? 1 - da / 0.12 : 0;
        const prevTrail = trail[i]! * decay;
        const nextTrail = beamHit > prevTrail ? beamHit : prevTrail;
        trail[i] = nextTrail;

        let lum = 0;
        let row = 0;

        // Outer concentric ring bands: harmonic wave modulation
        const ringBand = Math.sin(5 * a + t * 0.35);
        const outerRing1 = Math.abs(d - (0.94 + 0.03 * ringBand));
        const outerRing2 = Math.abs(d - (1.12 - 0.025 * Math.sin(3 * a - t * 0.35)));

        if (outerRing1 < 0.036) {
          lum = (1 - outerRing1 / 0.036) * (0.48 + 0.36 * (0.5 + 0.5 * ringBand));
          row = nextTrail > 0.24 ? 4 : 1;
        } else if (outerRing2 < 0.028) {
          lum = (1 - outerRing2 / 0.028) * 0.42;
          row = 0;
        }

        // Crosshair axes (telemetry reticle)
        if (d > 0.18 && d < 1.18 && (Math.abs(x) < 0.014 || Math.abs(y) < 0.016)) {
          const ax = 0.24;
          if (ax > lum) {
            lum = ax;
            row = 0;
          }
        }

        // Core sphere + 3D Lambertian + specular glints
        if (inSphere[i]) {
          const nz = sphereZ[i]!;
          const nl = x * lx + y * ly + nz * lz;
          const diff = nl > 0 ? nl : 0;

          // Meridians & latitude bands on rotating sphere
          const lon = Math.atan2(x, nz + 0.001) + t * 0.35;
          const grid =
            Math.abs(Math.sin(lon * 4)) < 0.14 || Math.abs(Math.sin(y * 7.5)) < 0.12
              ? 0.24
              : 0;

          // Specular glint crest
          const spec = nl > 0.74 ? Math.pow((nl - 0.74) / 0.26, 2.0) : 0;

          const baseSphere = 0.16 + diff * 0.52 + grid * 0.45;
          if (baseSphere > lum) {
            lum = baseSphere;
            row = diff > 0.42 ? 3 : 2;
          }

          if (spec > 0.1) {
            const sLum = 0.58 + spec * 0.42;
            if (sLum >= lum) {
              lum = sLum;
              row = 5;
            }
          }
        }

        // Pulsing nucleus
        if (d < 0.22) {
          const core = (1 - d / 0.22) * corePulse;
          if (core > lum) {
            lum = core;
            row = core > 0.44 ? 5 : 4;
          }
        }

        // Sweeping radar trail overlay
        if (nextTrail > 0.045 && d <= 1.16) {
          const tBoost = nextTrail * (0.58 + 0.42 * (1 - d / 1.25));
          if (tBoost > lum) {
            lum = tBoost;
            row = nextTrail > 0.62 ? 5 : 4;
          } else {
            lum = Math.min(1, lum + tBoost * 0.35);
            if (nextTrail > 0.68 && row < 4) row = 4;
          }
        }

        // Target blips + glint flare
        for (let bIdx = 0; bIdx < 4; bIdx++) {
          const ba = blipAngles[bIdx]!;
          const br = blipRadii[bIdx]!;
          if (Math.abs(d - br) < 0.045) {
            let bd = Math.abs(a - ba);
            if (bd > Math.PI) bd = TAU - bd;
            if (bd < 0.068) {
              let bSweep = sweep - ba;
              if (bSweep < 0) bSweep += TAU;
              const flare = Math.max(0.32, 1 - bSweep / 4.2);
              if (flare >= lum * 0.82) {
                lum = flare;
                row = flare > 0.6 ? 5 : 4;
              }
            }
          }
        }

        // Pointer heat overlay: glyph climbs the ramp, hot cells go ember-hot
        const en = energy[i]!;
        if (en > 0.04) {
          const eLum = en * 0.9;
          if (eLum > lum) {
            lum = eLum;
            row = en > 0.3 ? 5 : 4;
          } else {
            lum = Math.min(1, lum + en * 0.35);
            if (en > 0.45 && row < 4) row = 4;
          }
        }

        if (lum <= 0.07) continue;

        let gIdx = Math.floor(lum * (GLYPH_COUNT - 1));
        if (gIdx < 1) gIdx = 1;
        if (gIdx >= GLYPH_COUNT) gIdx = GLYPH_COUNT - 1;

        const r = (i / cols) | 0;
        const c = i - r * cols;

        ctx.drawImage(
          atlas,
          gIdx * cellPxW,
          row * cellPxH,
          cellPxW,
          cellPxH,
          padX + c * cellPxW,
          padY + r * cellPxH,
          cellPxW,
          cellPxH,
        );
      }

      const dt = performance.now() - t0;
      onFrameRef.current?.(dt);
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

    // Size canvas from real layout geometry before the first draw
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
      if (mql.matches) renderFrame(STATIC_TIME_SEC);
      syncLoop();
    };

    // Pointer heat source (inert under prefers-reduced-motion via the render guard)
    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      ptrCssX = e.clientX - rect.left;
      ptrCssY = e.clientY - rect.top;
      ptrActive = true;
    };
    const onPointerLeave = () => {
      ptrActive = false;
    };
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerleave", onPointerLeave);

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
      document.removeEventListener("visibilitychange", onVisibility);
      mql.removeEventListener("change", onMotionChange);
    };
  }, [cells]);

  return (
    <div className={`relative select-none ${className}`}>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="block w-full rounded-none bg-ink"
      />
      <p className="sr-only">
        Radar ASCII em tempo real representando a varredura contínua de superfície dos alvos ativos.
      </p>
    </div>
  );
}
