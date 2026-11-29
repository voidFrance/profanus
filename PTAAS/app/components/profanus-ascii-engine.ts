/**
 * Motor da animação ASCII: caracteres que formam radar → escudo → PROFANUS.
 * Canvas 2D puro, sem dependências. Devolve a função de limpeza.
 */
type Point = { x: number; y: number; tone: number };

const GLYPHS = ".:-=+*#%@";
/** brasa, calor, alabastro, sangue */
const TONES = ["#e0241f", "#ff7a45", "#f4f3ee", "#b41612"];
const HOLD_MS = [3200, 3200, 4600];

function paint(ctx: CanvasRenderingContext2D, shape: number, w: number, h: number) {
  const cx = w / 2;
  const cy = h / 2;
  const r = Math.min(w, h) * 0.42;
  ctx.clearRect(0, 0, w, h);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  // A cor desenhada codifica o tom: R = brasa, G = calor, B = alabastro.
  if (shape === 0) {
    ctx.strokeStyle = "#f00";
    ctx.lineWidth = Math.max(5, r * 0.035);
    for (const k of [1, 0.66, 0.33]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r * k, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = "#0f0";
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r * 0.96, -1.25, -0.55);
    ctx.fill();
    ctx.fillStyle = "#00f";
    ctx.beginPath();
    ctx.arc(cx - r * 0.42, cy + r * 0.3, r * 0.07, 0, Math.PI * 2);
    ctx.fill();
  } else if (shape === 1) {
    ctx.strokeStyle = "#f00";
    ctx.lineWidth = r * 0.13;
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx + r * 0.8, cy - r * 0.68);
    ctx.lineTo(cx + r * 0.72, cy + r * 0.22);
    ctx.quadraticCurveTo(cx + r * 0.55, cy + r * 0.74, cx, cy + r);
    ctx.quadraticCurveTo(cx - r * 0.55, cy + r * 0.74, cx - r * 0.72, cy + r * 0.22);
    ctx.lineTo(cx - r * 0.8, cy - r * 0.68);
    ctx.closePath();
    ctx.stroke();
    ctx.strokeStyle = "#00f";
    ctx.lineWidth = r * 0.16;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.36, cy);
    ctx.lineTo(cx - r * 0.08, cy + r * 0.28);
    ctx.lineTo(cx + r * 0.4, cy - r * 0.3);
    ctx.stroke();
  } else {
    const word = "PROFANUS";
    ctx.font = "800 100px Geist, system-ui, sans-serif";
    const size = Math.min((100 * w * 0.9) / ctx.measureText(word).width, h * 0.5);
    ctx.font = `800 ${size}px Geist, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#00f";
    ctx.fillText(word, cx, cy);
    ctx.fillStyle = "#f00";
    ctx.fillRect(w * 0.05, cy + size * 0.55, w * 0.9, Math.max(5, size * 0.07));
  }
}

function sample(shape: number, w: number, h: number, step: number): Point[] {
  const off = document.createElement("canvas");
  off.width = w;
  off.height = h;
  const ctx = off.getContext("2d", { willReadFrequently: true });
  if (!ctx) return [];
  paint(ctx, shape, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  const points: Point[] = [];
  for (let y = step >> 1; y < h; y += step) {
    for (let x = step >> 1; x < w; x += step) {
      const i = (y * w + x) * 4;
      if ((data[i + 3] ?? 0) < 128) continue;
      const red = data[i] ?? 0;
      const green = data[i + 1] ?? 0;
      const blue = data[i + 2] ?? 0;
      const tone = blue > red && blue > green ? 2 : green > red ? 1 : (x + y) % 7 === 0 ? 3 : 0;
      points.push({ x, y, tone });
    }
  }
  // Ordem baralhada e estável: a transição atravessa a forma toda.
  let seed = 7 + shape;
  for (let i = points.length - 1; i > 0; i--) {
    seed = (seed * 16807) % 2147483647;
    const j = seed % (i + 1);
    const a = points[i] as Point;
    points[i] = points[j] as Point;
    points[j] = a;
  }
  return points;
}

export function mountProfanusAscii(canvas: HTMLCanvasElement): () => void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");

  let w = 0;
  let h = 0;
  let cell = 8;
  let shapes: Point[][] = [];
  let count = 0;
  let px = new Float32Array(0);
  let py = new Float32Array(0);
  let vx = new Float32Array(0);
  let vy = new Float32Array(0);
  let atlas: HTMLCanvasElement[] = [];
  let shape = 0;
  let since = 0;
  let last = 0;
  let frame = 0;
  let visible = true;
  const pointer = { x: -1e4, y: -1e4 };

  const makeAtlas = (dpr: number) =>
    TONES.map((color) => {
      const sheet = document.createElement("canvas");
      sheet.width = Math.ceil(cell * 1.6 * dpr) * GLYPHS.length;
      sheet.height = Math.ceil(cell * 1.6 * dpr);
      const g = sheet.getContext("2d");
      if (g) {
        g.font = `600 ${cell * 1.45 * dpr}px "Geist Mono", ui-monospace, monospace`;
        g.fillStyle = color;
        g.textAlign = "center";
        g.textBaseline = "middle";
        const s = sheet.height;
        for (let i = 0; i < GLYPHS.length; i++) g.fillText(GLYPHS[i] as string, s * i + s / 2, s / 2);
      }
      return sheet;
    });

  const draw = (now: number) => {
    ctx.clearRect(0, 0, w, h);
    const points = shapes[shape] ?? [];
    if (points.length === 0) return;
    const still = motion.matches;
    const s = atlas[0]?.height ?? 1;
    const size = cell * 1.6;
    const sweep = ((now / 1800) % 1) * Math.PI * 2 - Math.PI;
    ctx.globalAlpha = 1;
    // Só os grãos necessários à forma ficam visíveis; os restantes viram poeira.
    for (let i = 0; i < count; i++) {
      const target = points[i % points.length] as Point;
      const dust = i >= points.length;
      let x = px[i] as number;
      let y = py[i] as number;
      if (!still) {
        let ax = (target.x - x) * 0.022;
        let ay = (target.y - y) * 0.022;
        const dx = x - pointer.x;
        const dy = y - pointer.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < 8100 && d2 > 0.01) {
          const d = Math.sqrt(d2);
          const force = (1 - d / 90) * 3.2;
          ax += (dx / d) * force;
          ay += (dy / d) * force;
        }
        vx[i] = ((vx[i] as number) + ax) * 0.84;
        vy[i] = ((vy[i] as number) + ay) * 0.84;
        x += vx[i] as number;
        y += vy[i] as number;
        px[i] = x;
        py[i] = y;
      } else {
        x = target.x;
        y = target.y;
        if (dust) break;
      }
      const speed = still ? 0 : Math.abs(vx[i] as number) + Math.abs(vy[i] as number);
      let level = 5 + Math.sin(now / 420 + x * 0.045 + y * 0.03) * 2 + speed * 0.9;
      let tone = speed > 2.2 ? 1 : target.tone;
      if (shape === 0 && !still) {
        let lag = sweep - Math.atan2(y - h / 2, x - w / 2);
        lag = (lag + Math.PI * 4) % (Math.PI * 2);
        if (lag < 0.7) {
          level += 3;
          tone = 1;
        }
      }
      const glyph = Math.max(0, Math.min(GLYPHS.length - 1, level | 0));
      if (i === points.length) ctx.globalAlpha = 0.12;
      ctx.drawImage(atlas[tone] as HTMLCanvasElement, glyph * s, 0, s, s, x - size / 2, y - size / 2, size, size);
    }
    ctx.globalAlpha = 1;
  };

  const tick = (now: number) => {
    since += last ? Math.min(now - last, 50) : 0;
    last = now;
    if (since > (HOLD_MS[shape] as number)) {
      shape = (shape + 1) % shapes.length;
      since = 0;
    }
    draw(now);
    frame = requestAnimationFrame(tick);
  };

  const stop = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
  };

  const start = () => {
    stop();
    if (motion.matches) {
      shape = 2;
      draw(0);
    } else if (visible && !document.hidden) {
      frame = requestAnimationFrame(tick);
    }
  };

  const resize = () => {
    const box = canvas.getBoundingClientRect();
    const nw = Math.round(box.width);
    const nh = Math.round(box.height);
    if (!nw || !nh || (nw === w && nh === h)) return;
    const ow = w;
    const oh = h;
    const opx = px;
    const opy = py;
    w = nw;
    h = nh;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cell = w < 520 ? 4 : w >= 1280 ? 10 : 8;
    shapes = [0, 1, 2].map((i) => sample(i, w, h, cell));
    count = Math.max(...shapes.map((p) => p.length));
    atlas = makeAtlas(dpr);
    px = new Float32Array(count);
    py = new Float32Array(count);
    vx = new Float32Array(count);
    vy = new Float32Array(count);
    const kept = ow && oh ? opx.length : 0;
    for (let i = 0; i < count; i++) {
      if (kept) {
        const j = i % kept;
        px[i] = ((opx[j] as number) * w) / ow;
        py[i] = ((opy[j] as number) * h) / oh;
      } else {
        px[i] = Math.random() * w;
        py[i] = Math.random() * h;
      }
    }
    start();
  };

  const onMove = (event: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    pointer.x = event.clientX - box.left;
    pointer.y = event.clientY - box.top;
  };
  const onLeave = () => {
    pointer.x = pointer.y = -1e4;
  };
  const onDown = (event: PointerEvent) => {
    onMove(event);
    for (let i = 0; i < count; i++) {
      const dx = (px[i] as number) - pointer.x;
      const dy = (py[i] as number) - pointer.y;
      const d = Math.hypot(dx, dy) || 1;
      const force = Math.max(0, 1 - d / 240) * 22;
      vx[i] = (vx[i] as number) + (dx / d) * force;
      vy[i] = (vy[i] as number) + (dy / d) * force;
    }
  };

  const sizes = new ResizeObserver(resize);
  sizes.observe(canvas);
  const seen = new IntersectionObserver(([entry]) => {
    visible = entry?.isIntersecting ?? true;
    start();
  });
  seen.observe(canvas);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerleave", onLeave);
  canvas.addEventListener("pointerdown", onDown);
  document.addEventListener("visibilitychange", start);
  motion.addEventListener("change", start);
  resize();

  return () => {
    stop();
    sizes.disconnect();
    seen.disconnect();
    canvas.removeEventListener("pointermove", onMove);
    canvas.removeEventListener("pointerleave", onLeave);
    canvas.removeEventListener("pointerdown", onDown);
    document.removeEventListener("visibilitychange", start);
    motion.removeEventListener("change", start);
  };
}
