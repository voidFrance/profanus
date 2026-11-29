/**
 * Cena 3D da selagem: o pedido e a resposta do achado aparecem como texto,
 * uma varredura acende o trecho que vaza dados, os caracteres giram num
 * redemoinho (a função de hash) e saem como os 64 caracteres do SHA-256 real.
 *
 * Um único draw call: quads instanciados com um atlas de glifos e um shader
 * que interpola quatro posições por glifo. Sem bibliotecas além do three.
 */
import type * as THREE from "three";

type Three = typeof import("three");

export const SCENE_END = 6.6;

export const PHASES = [
  { at: 0, label: "Pedido e resposta capturados no alvo" },
  { at: 1.9, label: "Procurando onde a resposta vaza dados" },
  { at: 3.6, label: "Selando pedido e resposta com SHA-256" },
  { at: 5.7, label: "Prova pronta. Qualquer alteração muda o hash." },
] as const;

const HOT_TOKENS = ["ten_99281a", "200 OK", "48210.50", "pix_e2e", "E00416968202611281158aB9"];
const ATLAS_COLS = 16;
const ATLAS_ROWS = 8;
const ATLAS_CW = 48;
const ATLAS_CH = 80;

const COLORS = {
  body: [0.63, 0.63, 0.67],
  dim: [0.35, 0.35, 0.4],
  hot: [1.0, 0.48, 0.27],
  hash: [1.0, 0.93, 0.88],
} as const;

const VERTEX = /* glsl */ `
attribute vec3 aS0;
attribute vec3 aS1;
attribute vec3 aS2;
attribute vec3 aS3;
attribute float aGlyph;
attribute float aHashSlot;
attribute float aHot;
attribute float aSeed;
attribute float aKind;

uniform float uTime;
uniform float uReal;
uniform vec2 uClick;
uniform float uClickT;
uniform vec2 uCell;
uniform vec2 uHashCell;
uniform float uScanX;
uniform float uScanOn;
uniform float uCols;
uniform float uRows;
uniform vec3 uColBody;
uniform vec3 uColDim;
uniform vec3 uColHot;
uniform vec3 uColHash;

varying vec2 vUv;
varying float vAlpha;
varying vec3 vColor;

float easeOut(float t) {
  t = clamp(t, 0.0, 1.0);
  return 1.0 - pow(1.0 - t, 3.0);
}

float rnd(float n) {
  return fract(sin(n * 12.9898) * 43758.5453);
}

void main() {
  float isHash = step(0.0, aHashSlot);
  float t1 = easeOut((uTime - 0.15 - aSeed * 0.35 - (aS1.x + 600.0) * 0.0006) / 1.05);
  float t2 = easeOut((uTime - 3.55 - aSeed * 0.45) / 0.9);
  float t3 = easeOut((uTime - 4.95 - aSeed * 0.35) / 0.95);

  vec3 p = mix(aS0, aS1, t1);

  float r = length(aS2.xy);
  float ang = uTime * (2.6 - r * 0.004) + aSeed * 6.2831;
  vec3 v = vec3(cos(ang) * r, sin(ang) * r * 0.55, aS2.z + sin(ang) * r * 0.45);
  p = mix(p, v, t2);
  p = mix(p, aS3, t3);
  p.y += (1.0 - isHash) * t3 * sin(uTime * 0.45 + aSeed * 20.0) * 7.0;

  // Clique: onda de choque que empurra os glifos para fora e volta.
  float age = uReal - uClickT;
  float shock = 0.0;
  if (age > 0.0 && age < 1.4) {
    vec2 dir = p.xy - uClick;
    float dist = length(dir) + 0.001;
    float front = age * 520.0;
    shock = exp(-pow((dist - front) / 70.0, 2.0)) * (1.0 - age / 1.4);
    p.xy += dir / dist * shock * 46.0;
    p.z += shock * 60.0;
  }

  vec2 size = mix(uCell, mix(uCell * 0.75, uHashCell, isHash), t3);

  float scr = floor(rnd(aSeed * 91.0 + floor(uTime * 16.0)) * 16.0);
  float hexSlot = scr < 10.0 ? 16.0 + scr : 55.0 + scr;
  float slot = aGlyph;
  if (t2 > 0.35) slot = hexSlot;
  if (isHash > 0.5 && t3 > 0.55) slot = aHashSlot;

  float col = mod(slot, uCols);
  float row = floor(slot / uCols);
  vUv = vec2((col + uv.x) / uCols, 1.0 - (row + 1.0 - uv.y) / uRows);

  float passed = step(aS1.x, uScanX);
  float band = uScanOn * (1.0 - smoothstep(0.0, 70.0, abs(aS1.x - uScanX)));
  vec3 base = mix(uColBody, uColDim, aKind);
  base = mix(base, uColHot, aHot * passed);
  base += vec3(1.0, 0.5, 0.3) * band * 0.9 * (1.0 - t2);
  base = mix(base, uColHot, t2 * 0.75);
  base = mix(base, uColHash, isHash * t3);
  base = mix(base, vec3(1.0, 0.62, 0.42), clamp(shock * 1.4, 0.0, 1.0));
  vColor = base;

  float fadeIn = easeOut(uTime / 0.6);
  vAlpha = fadeIn * mix(1.0, 0.14, (1.0 - isHash) * t3);

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  mv.xy += position.xy * size;
  gl_Position = projectionMatrix * mv;
}
`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uAtlas;
varying vec2 vUv;
varying float vAlpha;
varying vec3 vColor;

void main() {
  float a = texture2D(uAtlas, vUv).a * vAlpha;
  if (a < 0.02) discard;
  gl_FragColor = vec4(vColor, a);
}
`;

function slotOf(ch: string): number {
  const code = ch.charCodeAt(0);
  return code >= 32 && code <= 126 ? code - 32 : "?".charCodeAt(0) - 32;
}

interface Line {
  text: string;
  hot: boolean[];
}

/** Quebra as linhas longas preservando a máscara do trecho que vaza dados. */
function wrap(lines: string[], max: number): Line[] {
  const out: Line[] = [];
  for (const line of lines) {
    const mask = hotMask(line);
    if (line.length <= max) {
      out.push({ text: line, hot: mask });
      continue;
    }
    for (let i = 0; i < line.length; i += max) {
      const pad = i ? 2 : 0;
      out.push({
        text: " ".repeat(pad) + line.slice(i, i + max),
        hot: [...new Array<boolean>(pad).fill(false), ...mask.slice(i, i + max)],
      });
    }
  }
  return out;
}

function hotMask(line: string): boolean[] {
  const mask = new Array<boolean>(line.length).fill(false);
  for (const token of HOT_TOKENS) {
    let from = 0;
    for (;;) {
      const at = line.indexOf(token, from);
      if (at < 0) break;
      for (let i = at; i < at + token.length; i++) mask[i] = true;
      from = at + token.length;
    }
  }
  return mask;
}

interface Glyph {
  ch: string;
  x: number;
  y: number;
  hot: boolean;
  kind: 0 | 1;
}

function layout(request: string, response: string, w: number, h: number) {
  const stacked = w < 760;
  const pad = stacked ? 18 : 40;
  const maxCols = stacked ? 46 : 54;
  const blocks = [
    [{ text: "pedido enviado", hot: [] }, ...wrap(request.split("\n"), maxCols)],
    [{ text: "resposta recebida", hot: [] }, ...wrap(response.split("\n"), maxCols)],
  ];
  const colW = stacked ? w - pad * 2 : (w - pad * 3) / 2;
  const totalRows = stacked ? (blocks[0]?.length ?? 0) + (blocks[1]?.length ?? 0) + 1 : Math.max(blocks[0]?.length ?? 0, blocks[1]?.length ?? 0);
  const cw = Math.min(colW / maxCols, ((h - 90) / totalRows) / 1.75, 10.5);
  const ch = cw * 1.75;
  const glyphs: Glyph[] = [];

  blocks.forEach((lines, b) => {
    const x0 = stacked ? -w / 2 + pad : -w / 2 + pad + b * (colW + pad);
    const rowOffset = stacked && b === 1 ? (blocks[0]?.length ?? 0) + 1 : 0;
    const y0 = (totalRows * ch) / 2 - 10;
    lines.forEach(({ text: line, hot: mask }, r) => {
      for (let c = 0; c < line.length; c++) {
        const letter = line[c] as string;
        if (letter === " ") continue;
        glyphs.push({
          ch: letter,
          x: x0 + c * cw + cw / 2,
          y: y0 - (r + rowOffset) * ch,
          hot: r > 0 && Boolean(mask[c]),
          kind: r === 0 ? 1 : 0,
        });
      }
    });
  });

  const perRow = stacked ? 16 : 32;
  const hcw = Math.min(30, (w * 0.86) / perRow);
  return { glyphs, cw, ch, perRow, hcw, hch: hcw * 1.75 };
}

function buildAtlas(three: Three, fontFamily: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = ATLAS_CW * ATLAS_COLS;
  canvas.height = ATLAS_CH * ATLAS_ROWS;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#fff";
    ctx.font = `500 ${ATLAS_CH * 0.72}px ${fontFamily}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let i = 0; i < 95; i++) {
      const col = i % ATLAS_COLS;
      const row = Math.floor(i / ATLAS_COLS);
      ctx.fillText(String.fromCharCode(32 + i), col * ATLAS_CW + ATLAS_CW / 2, row * ATLAS_CH + ATLAS_CH / 2);
    }
  }
  const texture = new three.CanvasTexture(canvas);
  texture.minFilter = three.LinearMipmapLinearFilter;
  texture.magFilter = three.LinearFilter;
  texture.generateMipmaps = true;
  return texture;
}

export interface ProofSceneHandle {
  replay: () => void;
  /** Alvo de tempo da cena no modo controlado pela rolagem. */
  seek: (t: number) => void;
  dispose: () => void;
}

export interface ProofSceneOptions {
  canvas: HTMLCanvasElement;
  request: string;
  response: string;
  hash: string;
  fontFamily: string;
  reducedMotion: boolean;
  /** Quando definido, o tempo da cena vem da rolagem (0..SCENE_END) e não do relógio. */
  controlled?: boolean;
  onPhase: (index: number) => void;
}

export function mountProofScene(three: Three, options: ProofSceneOptions): ProofSceneHandle {
  const { canvas, request, response, hash, fontFamily, reducedMotion, onPhase } = options;
  const controlled = Boolean(options.controlled);
  let target = 0;
  let current = 0;
  const born = performance.now();
  // Fundo opaco igual ao da página: o brilho aditivo não lava o alfa.
  const renderer = new three.WebGLRenderer({ canvas, alpha: false, antialias: false, powerPreference: "high-performance" });
  renderer.setClearColor(0x050506, 1);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const scene = new three.Scene();
  const camera = new three.PerspectiveCamera(30, 1, 1, 6000);
  const atlas = buildAtlas(three, fontFamily);
  const uniforms = {
    uTime: { value: 0 },
    uReal: { value: 0 },
    uClick: { value: new three.Vector2(0, 0) },
    uClickT: { value: -10 },
    uCell: { value: new three.Vector2(8, 14) },
    uHashCell: { value: new three.Vector2(24, 42) },
    uScanX: { value: -9999 },
    uScanOn: { value: 0 },
    uCols: { value: ATLAS_COLS },
    uRows: { value: ATLAS_ROWS },
    uAtlas: { value: atlas },
    uColBody: { value: new three.Vector3(...COLORS.body) },
    uColDim: { value: new three.Vector3(...COLORS.dim) },
    uColHot: { value: new three.Vector3(...COLORS.hot) },
    uColHash: { value: new three.Vector3(...COLORS.hash) },
  };
  const material = new three.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: three.AdditiveBlending,
  });

  let mesh: THREE.Mesh | null = null;
  let width = 0;
  let height = 0;
  let builtW = 0;
  let builtH = 0;

  const build = (w: number, h: number) => {
    if (mesh) {
      scene.remove(mesh);
      mesh.geometry.dispose();
    }
    const plan = layout(request, response, w, h);
    const n = plan.glyphs.length;
    const s0 = new Float32Array(n * 3);
    const s1 = new Float32Array(n * 3);
    const s2 = new Float32Array(n * 3);
    const s3 = new Float32Array(n * 3);
    const glyph = new Float32Array(n);
    const hashSlot = new Float32Array(n).fill(-1);
    const hot = new Float32Array(n);
    const seed = new Float32Array(n);
    const kind = new Float32Array(n);
    const ring = Math.min(w, h) * 0.3;
    const step = Math.max(1, Math.floor(n / 64));
    const rows = 64 / plan.perRow;

    plan.glyphs.forEach((g, i) => {
      const k = i * 3;
      const rand = Math.random();
      s0[k] = (Math.random() - 0.5) * w * 1.3;
      s0[k + 1] = (Math.random() - 0.5) * h * 1.5;
      s0[k + 2] = -400 + Math.random() * 600;
      s1[k] = g.x;
      s1[k + 1] = g.y;
      s1[k + 2] = 0;
      const ang = Math.random() * Math.PI * 2;
      const rad = ring * (0.35 + 0.65 * Math.sqrt(rand));
      s2[k] = Math.cos(ang) * rad;
      s2[k + 1] = Math.sin(ang) * rad;
      s2[k + 2] = (Math.random() - 0.5) * ring * 0.5;
      s3[k] = (Math.random() - 0.5) * w * 1.15;
      s3[k + 1] = (Math.random() - 0.5) * h * 1.05;
      s3[k + 2] = -700 + Math.random() * 450;
      glyph[i] = slotOf(g.ch);
      hot[i] = g.hot ? 1 : 0;
      seed[i] = Math.random();
      kind[i] = g.kind;
    });

    for (let j = 0; j < 64 && j * step < n; j++) {
      const i = j * step;
      const k = i * 3;
      const col = j % plan.perRow;
      const row = Math.floor(j / plan.perRow);
      s3[k] = (col - (plan.perRow - 1) / 2) * plan.hcw;
      s3[k + 1] = ((rows - 1) / 2 - row) * plan.hch * 1.05;
      s3[k + 2] = 40;
      hashSlot[i] = slotOf(hash[j] ?? "0");
    }

    const base = new three.PlaneGeometry(1, 1);
    const geometry = new three.InstancedBufferGeometry();
    geometry.index = base.index;
    geometry.setAttribute("position", base.getAttribute("position"));
    geometry.setAttribute("uv", base.getAttribute("uv"));
    geometry.setAttribute("aS0", new three.InstancedBufferAttribute(s0, 3));
    geometry.setAttribute("aS1", new three.InstancedBufferAttribute(s1, 3));
    geometry.setAttribute("aS2", new three.InstancedBufferAttribute(s2, 3));
    geometry.setAttribute("aS3", new three.InstancedBufferAttribute(s3, 3));
    geometry.setAttribute("aGlyph", new three.InstancedBufferAttribute(glyph, 1));
    geometry.setAttribute("aHashSlot", new three.InstancedBufferAttribute(hashSlot, 1));
    geometry.setAttribute("aHot", new three.InstancedBufferAttribute(hot, 1));
    geometry.setAttribute("aSeed", new three.InstancedBufferAttribute(seed, 1));
    geometry.setAttribute("aKind", new three.InstancedBufferAttribute(kind, 1));
    geometry.instanceCount = n;

    uniforms.uCell.value.set(plan.cw * 1.05, plan.ch * 0.95);
    uniforms.uHashCell.value.set(plan.hcw * 1.02, plan.hch);

    mesh = new three.Mesh(geometry, material);
    mesh.frustumCulled = false;
    scene.add(mesh);
  };

  const resize = () => {
    const box = canvas.getBoundingClientRect();
    const w = Math.round(box.width);
    const h = Math.round(box.height);
    if (!w || !h || (w === width && h === height)) return;
    width = w;
    height = h;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.position.set(0, 0, h / 2 / Math.tan((camera.fov * Math.PI) / 360));
    camera.updateProjectionMatrix();
    // Refaz o layout só quando a mudança é grande ou troca o arranjo (lado a lado / empilhado).
    if (!mesh || Math.abs(w - builtW) >= 24 || Math.abs(h - builtH) >= 24 || w < 760 !== builtW < 760) {
      builtW = w;
      builtH = h;
      build(w, h);
    }
    if (!frame) render(performance.now());
  };

  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  let start = performance.now();
  let frame = 0;
  let lastDraw = 0;
  let lastPhase = -1;
  let visible = true;
  let pausedAt = 0;

  const render = (now: number) => {
    let t: number;
    if (reducedMotion) t = 9;
    else if (controlled) {
      current += (target - current) * 0.12;
      t = current;
    } else t = (now - start) / 1000;
    uniforms.uTime.value = t;
    uniforms.uReal.value = (now - born) / 1000;
    const scan = (t - 1.9) / 1.5;
    uniforms.uScanX.value = scan < 0 ? -9999 : -width / 2 - 80 + Math.min(scan, 2) * (width + 160);
    uniforms.uScanOn.value = scan > 0 && scan < 1.08 ? 1 : 0;
    pointer.x += (pointer.tx - pointer.x) * 0.06;
    pointer.y += (pointer.ty - pointer.y) * 0.06;
    camera.position.x = pointer.x * 40;
    camera.position.y = pointer.y * 24;
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);

    let phase = 0;
    PHASES.forEach((entry, i) => {
      if (t >= entry.at) phase = i;
    });
    if (phase !== lastPhase) {
      lastPhase = phase;
      onPhase(phase);
    }
  };

  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    // Depois da selagem só resta a deriva da poeira: 24 fps bastam.
    const fps = !controlled && (now - start) / 1000 > SCENE_END ? 24 : 60;
    if (now - lastDraw < 1000 / fps - 2) return;
    lastDraw = now;
    render(now);
  };

  const stop = () => {
    if (frame) pausedAt = performance.now();
    cancelAnimationFrame(frame);
    frame = 0;
  };
  const run = () => {
    stop();
    if (reducedMotion) {
      render(performance.now());
      return;
    }
    if (visible && !document.hidden) {
      // O relógio da cena não corre enquanto ela está fora da tela.
      if (pausedAt) start += performance.now() - pausedAt;
      pausedAt = 0;
      frame = requestAnimationFrame(tick);
    }
  };

  const onMove = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    const box = canvas.getBoundingClientRect();
    pointer.tx = ((event.clientX - box.left) / box.width - 0.5) * 2;
    pointer.ty = -((event.clientY - box.top) / box.height - 0.5) * 2;
  };
  const onDown = (event: PointerEvent) => {
    if (reducedMotion) return;
    const box = canvas.getBoundingClientRect();
    uniforms.uClick.value.set(event.clientX - box.left - box.width / 2, -(event.clientY - box.top - box.height / 2));
    uniforms.uClickT.value = (performance.now() - born) / 1000;
  };
  const onLeave = () => {
    pointer.tx = 0;
    pointer.ty = 0;
  };

  const sizes = new ResizeObserver(resize);
  sizes.observe(canvas);
  const seen = new IntersectionObserver(([entry]) => {
    visible = entry?.isIntersecting ?? true;
    run();
  });
  seen.observe(canvas);
  window.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerdown", onDown);
  document.documentElement.addEventListener("pointerleave", onLeave);
  document.addEventListener("visibilitychange", run);
  resize();
  run();

  return {
    seek: (t: number) => {
      target = Math.max(0, Math.min(SCENE_END + 1, t));
    },
    replay: () => {
      start = performance.now();
      pausedAt = 0;
      lastPhase = -1;
      run();
    },
    dispose: () => {
      stop();
      sizes.disconnect();
      seen.disconnect();
      window.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerdown", onDown);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", run);
      mesh?.geometry.dispose();
      material.dispose();
      atlas.dispose();
      renderer.dispose();
    },
  };
}
