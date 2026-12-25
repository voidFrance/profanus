import { Renderer, Program, Mesh, Triangle, Vec2 } from "ogl";

/**
 * Fundo WebGL Dither + Grid-Scan (inspirado em React Bits `backgrounds/dither`
 * e `backgrounds/grid-scan`), 100% GPU via OGL (~8KB), zero magnetismo.
 * - Matriz Bayer 4x4 animada por ruído FBM
 * - Grade técnica discreta + linha de varredura lenta
 * - Reage suavemente à posição do ponteiro como luz óptica
 * - Pausa fora do viewport / aba oculta / prefers-reduced-motion
 */
export function initAmbientShader(canvas: HTMLCanvasElement): () => void {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduced) return () => {};

  let renderer: Renderer;
  try {
    renderer = new Renderer({
      canvas,
      alpha: true,
      antialias: false,
      dpr: Math.min(window.devicePixelRatio || 1, 1.5),
    });
  } catch {
    return () => {};
  }

  const gl = renderer.gl;
  gl.clearColor(0, 0, 0, 0);

  const vertex = /* glsl */ `
    attribute vec2 position;
    varying vec2 vUv;
    void main() {
      vUv = position * 0.5 + 0.5;
      gl_Position = vec4(position, 0.0, 1.0);
    }
  `;

  const fragment = /* glsl */ `
    precision mediump float;
    varying vec2 vUv;
    uniform float uTime;
    uniform vec2 uRes;
    uniform vec2 uPtr;
    uniform float uLight;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }

    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
        f.y
      );
    }

    float fbm(vec2 p) {
      float v = 0.0;
      float a = 0.5;
      for (int i = 0; i < 3; i++) {
        v += a * noise(p);
        p *= 2.03;
        a *= 0.5;
      }
      return v;
    }

    // Threshold Bayer 4x4 para efeito Dither nítido
    float bayer4(vec2 frag) {
      vec2 p = mod(floor(frag), 4.0);
      float idx = p.x + p.y * 4.0;
      if (idx < 0.5) return 0.0 / 16.0;
      if (idx < 1.5) return 8.0 / 16.0;
      if (idx < 2.5) return 2.0 / 16.0;
      if (idx < 3.5) return 10.0 / 16.0;
      if (idx < 4.5) return 12.0 / 16.0;
      if (idx < 5.5) return 4.0 / 16.0;
      if (idx < 6.5) return 14.0 / 16.0;
      if (idx < 7.5) return 6.0 / 16.0;
      if (idx < 8.5) return 3.0 / 16.0;
      if (idx < 9.5) return 11.0 / 16.0;
      if (idx < 10.5) return 1.0 / 16.0;
      if (idx < 11.5) return 9.0 / 16.0;
      if (idx < 12.5) return 15.0 / 16.0;
      if (idx < 13.5) return 7.0 / 16.0;
      if (idx < 14.5) return 13.0 / 16.0;
      return 5.0 / 16.0;
    }

    void main() {
      vec2 aspect = vec2(uRes.x / max(uRes.y, 1.0), 1.0);
      vec2 uv = (vUv - 0.5) * aspect;
      vec2 ptr = (uPtr - 0.5) * aspect;

      // Campo FBM pixelado para leitura gráfica estilo dither
      vec2 cell = floor(gl_FragCoord.xy / 3.0) * 3.0;
      vec2 cUv = (cell / uRes - 0.5) * aspect;
      float t = uTime * 0.14;
      float n = fbm(cUv * 2.4 + vec2(t, -t * 0.55));
      float d = length(uv - ptr);
      float ptrLight = exp(-d * d * 3.2) * 0.55;

      // Dither quantizado
      float threshold = bayer4(gl_FragCoord.xy / 3.0);
      float field = clamp(n * 0.58 + ptrLight - 0.18, 0.0, 1.0);
      float ditherMask = step(threshold, field);

      // Grade técnica (grid-scan)
      vec2 gridUv = fract(gl_FragCoord.xy / 64.0);
      float gridX = 1.0 - smoothstep(0.0, 0.025, min(gridUv.x, 1.0 - gridUv.x));
      float gridY = 1.0 - smoothstep(0.0, 0.025, min(gridUv.y, 1.0 - gridUv.y));
      float grid = max(gridX, gridY) * (0.14 + ptrLight * 0.42);

      // Feixe de varredura horizontal contínuo
      float scanPos = 1.0 - fract(uTime * 0.095);
      float scanDist = abs(vUv.y - scanPos);
      float scanLine = exp(-scanDist * scanDist * 4200.0) * 0.85;
      float scanHalo = exp(-scanDist * scanDist * 75.0) * 0.16;

      vec3 ember = uLight > 0.5 ? vec3(0.74, 0.14, 0.10) : vec3(0.925, 0.184, 0.141);
      vec3 neutral = uLight > 0.5 ? vec3(0.28, 0.24, 0.22) : vec3(0.45, 0.39, 0.38);

      float edgeFade = smoothstep(0.0, 0.18, vUv.y) * smoothstep(1.0, 0.78, vUv.y);
      float alphaDither = ditherMask * field * 0.28 * edgeFade;
      float alphaGrid = grid * edgeFade * 0.42;
      float alphaScan = (scanLine + scanHalo) * edgeFade;

      vec3 col = mix(neutral, ember, clamp(ptrLight * 1.4 + scanLine * 2.0 + scanHalo * 3.0, 0.0, 1.0));
      float alpha = clamp(alphaDither + alphaGrid + alphaScan * 0.45, 0.0, 0.58);

      gl_FragColor = vec4(col, alpha);
    }
  `;

  const geometry = new Triangle(gl);
  const pointer = new Vec2(0.68, 0.54);
  const target = new Vec2(0.68, 0.54);

  const program = new Program(gl, {
    vertex,
    fragment,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uRes: { value: new Vec2(window.innerWidth, window.innerHeight) },
      uPtr: { value: pointer },
      uLight: { value: document.documentElement.classList.contains("theme-light") ? 1 : 0 },
    },
  });

  const mesh = new Mesh(gl, { geometry, program });

  const resize = () => {
    const parent = canvas.parentElement;
    const w = parent ? parent.clientWidth : window.innerWidth;
    const h = parent ? parent.clientHeight : window.innerHeight;
    renderer.setSize(w, h);
    program.uniforms.uRes.value.set(w, h);
  };
  resize();

  const onMove = (e: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    target.x = (e.clientX - rect.left) / rect.width;
    target.y = 1 - (e.clientY - rect.top) / rect.height;
  };

  let visible = true;
  let raf = 0;
  const start = performance.now();

  const observer = new IntersectionObserver(
    (entries) => {
      visible = entries.some((entry) => entry.isIntersecting);
      if (visible && !raf && !document.hidden) raf = requestAnimationFrame(loop);
    },
    { threshold: 0.01 },
  );
  observer.observe(canvas);

  const onVisibility = () => {
    if (document.hidden) {
      cancelAnimationFrame(raf);
      raf = 0;
    } else if (visible && !raf) {
      raf = requestAnimationFrame(loop);
    }
  };

  const themeObserver = new MutationObserver(() => {
    program.uniforms.uLight.value = document.documentElement.classList.contains("theme-light") ? 1 : 0;
  });
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

  const loop = (now: number) => {
    if (!visible || document.hidden) {
      raf = 0;
      return;
    }
    pointer.x += (target.x - pointer.x) * 0.08;
    pointer.y += (target.y - pointer.y) * 0.08;
    program.uniforms.uTime.value = (now - start) * 0.001;
    renderer.render({ scene: mesh });
    raf = requestAnimationFrame(loop);
  };

  window.addEventListener("resize", resize, { passive: true });
  window.addEventListener("pointermove", onMove, { passive: true });
  document.addEventListener("visibilitychange", onVisibility);
  raf = requestAnimationFrame(loop);

  return () => {
    cancelAnimationFrame(raf);
    observer.disconnect();
    themeObserver.disconnect();
    window.removeEventListener("resize", resize);
    window.removeEventListener("pointermove", onMove);
    document.removeEventListener("visibilitychange", onVisibility);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  };
}
