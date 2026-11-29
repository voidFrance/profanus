"use client";

import { useEffect, useRef } from "react";

export interface HalftoneFieldProps {
  className?: string;
}

const TAU = Math.PI * 2;
const MAX_DPR = 1.5;

function tokenColor(styles: CSSStyleDeclaration, name: string): string {
  const value = styles.getPropertyValue(name).trim();
  // `CanvasText` é cor de sistema: só aparece se o token não estiver definido.
  return value || "CanvasText";
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/**
 * Esfera halftone em canvas: pontos numa esfera de Fibonacci, rotação lenta,
 * luz fixa e calor local sob o ponteiro. `transform` não entra aqui — o canvas
 * desenha num espaço CSS já escalado por DPR, sem alocar buffers por frame.
 *
 * Com `prefers-reduced-motion: reduce` desenha um único frame estático e o
 * ponteiro fica inerte. Pausa fora do viewport e com o separador oculto.
 */
export function HalftoneField({ className = "" }: HalftoneFieldProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const styles = getComputedStyle(document.documentElement);
    const palette = [
      tokenColor(styles, "--color-alabaster-400"),
      tokenColor(styles, "--color-alabaster-300"),
      tokenColor(styles, "--color-ember"),
      tokenColor(styles, "--color-ember-hot"),
    ] as const;
    const alphas = [0.32, 0.5, 0.68, 0.88] as const;

    // Luz fixa vinda de cima e à esquerda, ligeiramente à frente do plano.
    const lightX = -0.42;
    const lightY = -0.58;
    const lightZ = 0.7;

    let width = 0;
    let height = 0;
    let centerX = 0;
    let centerY = 0;
    let radius = 0;
    // Buffers pré-alocados em `measure()`: o `draw()` só os preenche.
    let points = new Float32Array(0);
    let screenXs = new Float32Array(0);
    let screenYs = new Float32Array(0);
    let dotRadii = new Float32Array(0);
    let bucketOf = new Uint8Array(0);
    let pointCount = 0;
    let visibleCount = 0;
    let lastPointCap = 0;

    // Rect em cache: lido em `measure()`/scroll, nunca por evento de ponteiro.
    let rectLeft = 0;
    let rectTop = 0;
    let rectWidth = 0;
    let rectHeight = 0;

    let pointerInside = false;
    let pointerX = 0;
    let pointerY = 0;
    let pointerHeat = 0;
    let tiltX = 0;
    let tiltY = 0;

    let elapsed = 0;
    let lastMs = 0;
    let running = false;
    let rafId = 0;
    let inView = true;

    const mql = window.matchMedia("(prefers-reduced-motion: reduce)");
    const narrowMql = window.matchMedia("(max-width: 1023px)");

    const measure = (): boolean => {
      const rect = canvas.getBoundingClientRect();
      rectLeft = rect.left;
      rectTop = rect.top;
      rectWidth = rect.width;
      rectHeight = rect.height;

      const nextWidth = Math.round(rect.width);
      const nextHeight = Math.round(rect.height);
      if (nextWidth < 24 || nextHeight < 24) return false;

      const dpr = clamp(window.devicePixelRatio || 1, 1, MAX_DPR);
      const pixelWidth = Math.round(nextWidth * dpr);
      const pixelHeight = Math.round(nextHeight * dpr);
      const pointCap = narrowMql.matches ? 1000 : 1600;
      if (
        nextWidth === width &&
        nextHeight === height &&
        canvas.width === pixelWidth &&
        canvas.height === pixelHeight &&
        pointCap === lastPointCap
      ) {
        return true;
      }

      width = nextWidth;
      height = nextHeight;
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      centerX = width * 0.5;
      centerY = height * 0.5;
      radius = Math.min(width, height) * 0.42;

      lastPointCap = pointCap;
      pointCount = Math.round(clamp(radius * 6, 700, pointCap));
      points = new Float32Array(pointCount * 3);
      screenXs = new Float32Array(pointCount);
      screenYs = new Float32Array(pointCount);
      dotRadii = new Float32Array(pointCount);
      bucketOf = new Uint8Array(pointCount);
      // Distribuição uniforme com PRNG determinístico: evita os braços
      // visíveis da espiral de Fibonacci nesta escala.
      let seed = 0x9e3779b9;
      const random = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      for (let i = 0; i < pointCount; i++) {
        const z = random() * 2 - 1;
        const angle = random() * TAU;
        const ring = Math.sqrt(Math.max(0, 1 - z * z));
        points[i * 3] = Math.cos(angle) * ring;
        points[i * 3 + 1] = z;
        points[i * 3 + 2] = Math.sin(angle) * ring;
      }
      return true;
    };

    const draw = (timeMs: number) => {
      if (width === 0 || height === 0 || pointCount === 0) return;

      const dt =
        lastMs === 0 ? 1 / 60 : Math.min(0.05, Math.max(0, (timeMs - lastMs) / 1000));
      lastMs = timeMs;

      if (!mql.matches) elapsed += dt;

      // O ponteiro inclina a esfera e aquece os pontos próximos. O calor
      // persiste enquanto o cursor está dentro e arrefece ao sair.
      const normX = clamp((pointerX - centerX) / Math.max(1, radius), -1.2, 1.2);
      const normY = clamp((pointerY - centerY) / Math.max(1, radius), -1.2, 1.2);
      const targetTiltY = pointerInside ? normX * 0.34 : 0;
      const targetTiltX = pointerInside ? normY * 0.22 : 0;
      tiltX += (targetTiltX - tiltX) * 0.055;
      tiltY += (targetTiltY - tiltY) * 0.055;
      pointerHeat += ((pointerInside ? 1 : 0) - pointerHeat) * (pointerInside ? 0.16 : 0.055);

      const rotationY = elapsed * 0.12 + tiltY;
      const rotationX = -0.16 + tiltX;
      const cosY = Math.cos(rotationY);
      const sinY = Math.sin(rotationY);
      const cosX = Math.cos(rotationX);
      const sinX = Math.sin(rotationX);
      const heatRadius = Math.max(60, radius * 0.6);

      ctx.clearRect(0, 0, width, height);

      // Fase 1: projectar e classificar em 16 buckets (cor × alfa).
      visibleCount = 0;
      for (let i = 0; i < pointCount; i++) {
        const bx = points[i * 3]!;
        const by = points[i * 3 + 1]!;
        const bz = points[i * 3 + 2]!;

        const x1 = bx * cosY + bz * sinY;
        const z1 = -bx * sinY + bz * cosY;
        const y1 = by * cosX - z1 * sinX;
        const z2 = by * sinX + z1 * cosX;

        // Hemisfério frontal apenas: a esfera lê-se como sólido, não arame.
        if (z2 < -0.02) continue;

        const px = centerX + x1 * radius;
        const py = centerY - y1 * radius;

        const diff = Math.max(0, x1 * lightX + y1 * lightY + z2 * lightZ);
        // Rim light discreto no contorno: volume sem estourar a borda.
        const rim = Math.pow(1 - clamp(z2, 0, 1), 3);
        const dx = px - pointerX;
        const dy = py - pointerY;
        const heat = pointerHeat * Math.exp(-((dx * dx + dy * dy) / (heatRadius * heatRadius)) * 2.1);

        let colorIndex = 0;
        if (heat > 0.5) colorIndex = 3;
        else if (heat > 0.15) colorIndex = 2;
        else if (diff > 0.62) colorIndex = 1;

        const alpha = clamp(0.24 + diff * 0.56 + rim * 0.16 + heat * 0.45, 0, 1);
        const alphaIndex = Math.min(3, Math.floor(alpha * 4));
        const dot = (0.8 + diff * 2.1 + heat * 1.8) * (0.72 + 0.38 * z2);

        const slot = visibleCount++;
        screenXs[slot] = px;
        screenYs[slot] = py;
        dotRadii[slot] = Math.max(0.5, dot);
        bucketOf[slot] = colorIndex * 4 + alphaIndex;
      }

      // Fase 2: 16 passes sobre o path corrente. `moveTo` abre um subpath por
      // ponto; sem isto o `arc` liga os pontos anteriores com uma linha.
      for (let b = 0; b < 16; b++) {
        ctx.beginPath();
        let hasPoints = false;
        for (let j = 0; j < visibleCount; j++) {
          if (bucketOf[j] !== b) continue;
          const x = screenXs[j]!;
          const y = screenYs[j]!;
          const r = dotRadii[j]!;
          ctx.moveTo(x + r, y);
          ctx.arc(x, y, r, 0, TAU);
          hasPoints = true;
        }
        if (!hasPoints) continue;
        ctx.globalAlpha = alphas[b % 4]!;
        ctx.fillStyle = palette[Math.floor(b / 4)]!;
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    const tick = (now: number) => {
      if (!running) return;
      draw(now);
      rafId = requestAnimationFrame(tick);
    };

    const syncLoop = () => {
      const shouldRun = !mql.matches && !document.hidden && inView;
      if (shouldRun && !running) {
        running = true;
        lastMs = 0;
        rafId = requestAnimationFrame(tick);
      } else if (!shouldRun && running) {
        running = false;
        cancelAnimationFrame(rafId);
        lastMs = 0;
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!inView || document.hidden || mql.matches || event.pointerType === "touch") return;
      if (rectWidth === 0 || rectHeight === 0) return;
      const x = event.clientX - rectLeft;
      const y = event.clientY - rectTop;
      if (
        x < -90 ||
        x > rectWidth + 90 ||
        y < -90 ||
        y > rectHeight + 90
      ) {
        pointerInside = false;
        return;
      }
      pointerX = x;
      pointerY = y;
      pointerInside = true;
    };

    const onPointerLeave = () => {
      pointerInside = false;
    };

    const onScroll = () => {
      if (!inView || document.hidden || mql.matches) return;
      const rect = canvas.getBoundingClientRect();
      rectLeft = rect.left;
      rectTop = rect.top;
    };

    const onWindowBlur = () => {
      pointerInside = false;
    };

    const onMotionChange = () => {
      pointerInside = false;
      pointerHeat = 0;
      if (mql.matches) {
        running = false;
        cancelAnimationFrame(rafId);
        elapsed = 1.7;
        lastMs = 0;
        draw(1.7);
      } else {
        syncLoop();
      }
    };

    const renderStatic = () => {
      elapsed = 1.7;
      lastMs = 0;
      draw(1.7);
    };

    const onNarrowChange = () => {
      if (measure() && (!running || mql.matches)) renderStatic();
    };

    measure();
    if (mql.matches) renderStatic();
    else syncLoop();

    const resizeObserver = new ResizeObserver(() => {
      const wasReady = measure();
      if (wasReady && (!running || mql.matches)) renderStatic();
    });
    resizeObserver.observe(canvas);

    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        inView = entry.isIntersecting;
        syncLoop();
      },
      { threshold: 0.02 },
    );
    intersectionObserver.observe(canvas);

    const onVisibility = () => syncLoop();

    // O canvas tem `pointer-events: none`; o herói recebe os eventos e faz
    // bubble. Nada é ouvido em `window`, nem fora do viewport.
    const hero = canvas.closest("section") ?? canvas.parentElement;
    hero?.addEventListener("pointermove", onPointerMove, { passive: true });
    hero?.addEventListener("pointerleave", onPointerLeave);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("blur", onWindowBlur);
    document.addEventListener("visibilitychange", onVisibility);
    mql.addEventListener("change", onMotionChange);
    narrowMql.addEventListener("change", onNarrowChange);

    return () => {
      running = false;
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      hero?.removeEventListener("pointermove", onPointerMove);
      hero?.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("blur", onWindowBlur);
      document.removeEventListener("visibilitychange", onVisibility);
      mql.removeEventListener("change", onMotionChange);
      narrowMql.removeEventListener("change", onNarrowChange);
    };
  }, []);

  return (
    <div aria-hidden="true" className={`pointer-events-none select-none ${className}`}>
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
}
