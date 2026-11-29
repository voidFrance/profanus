/**
 * Cena ASCII: um invasor tenta forçar o login; o Profanus, escondido na
 * sombra dele, salta, bloqueia o ataque e entrega o relatório em papel.
 * Canvas 2D puro, sem dependências. Ciclo de 16 s. Devolve a limpeza.
 */
const COLS = 96;
const ROWS = 28;
const LOOP = 16;

const C = {
  floor: "#23232b",
  shadow: "#1c1c25",
  body: "#565662",
  dim: "#353542",
  grey: "#8e8e98",
  light: "#a1a1aa",
  white: "#f4f3ee",
  ember: "#e0241f",
  hot: "#ff7a45",
  blood: "#b41612",
  ok: "#22c55e",
  warn: "#f59e0b",
} as const;
type Col = keyof typeof C;
const KEYS = Object.keys(C) as Col[];

const INK = "#09090b";
const INK2 = "#4a4a52";
const PAPER = "#f2f0e8";
const RULE = "#c9c5b6";

const HACKER = [
  "  ▄██████▄",
  " ██▀    ▀██",
  " █  ▄  ▄  █",
  " ██▄    ▄██",
  "  ▀██████▀",
  " ▄████████▄",
  "████████████",
  "████████████",
  " ██████████",
  "  ███  ███",
  "  ███  ███",
  " ▀▀▀▀  ▀▀▀▀",
];

const GUARD = [
  "  ▄▄▄▄▄",
  " █ ● ● █",
  " ▀▄▄▄▄▄▀",
  "▐█▀▀P▀▀█▌",
  " █▄▄▄▄▄█",
  "  ▀   ▀",
];

const PAYLOADS = ["»»", "{x}", "01", "$_", "<?>", "##", "//", "%00"];
const NOISE = "#%&@*+=?";
const SPARK = "▁▂▃▄▅▆▇█";
const SHIELD_OFF = [2, 1, 0, 0, 0, 1, 2];
const SHIELD_GLYPH = ["/", "(", "(", "(", "(", "(", "\\"];

type Seg = [text: string, color: string, bold?: boolean];
const field = (key: string, value: string, color: string = INK): Seg[] => [
  [key.padEnd(13), INK2],
  [value, color],
];
const REPORT: Seg[][] = [
  [["RELATÓRIO DE DEFESA", INK, true], [" ".repeat(13) + "PROFANUS", C.ember, true]],
  [["─".repeat(40), RULE]],
  field("Alvo", "login.loja.com.br"),
  field("Ataque", "força bruta no login"),
  field("Origem", "203.0.113.47"),
  field("Tentativas", "1.284 em 40 s"),
  field("Resultado", "bloqueado", C.ember),
  field("Dados", "nenhum acessado"),
  [],
  field("Prova", "requisições anexadas ✓"),
  field("A fazer", "limitar tentativas por IP"),
  [["─".repeat(40), RULE]],
  [["28/11/2026 23:02:14", INK2], [" ".repeat(15) + "ass. P", INK2]],
];

const CAPTIONS: Array<[number, string]> = [
  [0, "tudo calmo. ou quase."],
  [2.6, "um invasor tenta entrar"],
  [4.6, "o Profanus estava esperando, na sombra dele"],
  [6.0, "ataque bloqueado na hora"],
  [8.6, "e a prova vai para o relatório"],
];

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const ease = (v: number) => 1 - Math.pow(1 - clamp(v), 3);
const hash = (n: number) => {
  const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
};

export function mountProfanusAttack(canvas: HTMLCanvasElement): () => void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");

  const chars: string[] = new Array<string>(COLS * ROWS).fill(" ");
  const cols: Array<Col | null> = new Array<Col | null>(COLS * ROWS).fill(null);
  let W = 0;
  let H = 0;
  let font = "monospace";
  let t0 = performance.now();
  let raf = 0;
  let lastDraw = 0;
  let visible = true;
  let pausedAt = 0;

  const set = (x: number, y: number, ch: string, col: Col) => {
    const cx = Math.round(x);
    const cy = Math.round(y);
    if (cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS) return;
    chars[cy * COLS + cx] = ch;
    cols[cy * COLS + cx] = col;
  };
  const put = (x: number, y: number, text: string, col: Col) => {
    let i = 0;
    for (const ch of text) {
      if (ch !== " ") set(x + i, y, ch, col);
      i++;
    }
  };
  const typed = (x: number, y: number, text: string, count: number, col: Col) =>
    put(x, y, Array.from(text).slice(0, Math.max(0, Math.floor(count))).join(""), col);
  const sprite = (x: number, y: number, lines: string[], col: Col, reveal = 1, frame = 0) => {
    lines.forEach((line, r) => {
      let c = 0;
      for (const ch of line) {
        if (ch !== " ") {
          const k = r * 31 + c;
          if (reveal >= 1 || hash(k) < reveal) set(x + c, y + r, ch, col);
          else if (hash(k + frame * 0.13) < 0.6)
            set(x + c, y + r, NOISE[Math.floor(hash(k * 7 + frame) * NOISE.length)] as string, "hot");
        }
        c++;
      }
    });
  };

  const guardPos = (u: number) => ({
    x: 7 + 49 * u,
    y: 5 + 14 * u - Math.sin(Math.PI * u) * 5,
  });

  const scene = (t: number) => {
    chars.fill(" ");
    cols.fill(null);
    const frame = Math.floor(t * 30);
    const f10 = Math.floor(t * 10);

    put(0, 25, "─".repeat(COLS), "floor");

    // Sombra do invasor na parede, projectada pela luz do sistema.
    for (let r = 3; r <= 24; r++) {
      for (let c = 0; c <= 24; c++) {
        const head = ((c - 11) / 5.5) ** 2 + ((r - 7) / 3.2) ** 2 <= 1;
        const half = r < 10 ? -1 : r < 12 ? 4 + (r - 10) * 2.5 : Math.min(10, 9 + (r - 12) * 0.15);
        if (head || Math.abs(c - 11) <= half) set(c, r, "░", "shadow");
      }
    }
    if (t < 4.6) {
      const blink = (t > 1.4 && t < 1.52) || (t > 3.1 && t < 3.22);
      const wide = t > 4.2;
      const eye = blink ? "-" : wide ? "●" : "•";
      set(10, 6, eye, wide ? "hot" : "ember");
      set(12, 6, eye, wide ? "hot" : "ember");
    }

    // Sistema.
    const sx = 74;
    const sy = 12;
    const row = "│" + " ".repeat(18) + "│";
    put(sx, sy, "┌" + "─".repeat(18) + "┐", "dim");
    put(sx, sy + 1, row, "dim");
    put(sx + 2, sy + 1, "SISTEMA", "light");
    put(sx, sy + 2, "├" + "─".repeat(18) + "┤", "dim");
    const alarm = t > 4.6 && t < 6.0;
    ["api", "banco", "login"].forEach((name, i) => {
      const hit = name === "login" && alarm;
      put(sx, sy + 3 + i, row, "dim");
      put(sx + 2, sy + 3 + i, name, hit ? "warn" : "grey");
      set(sx + 17, sy + 3 + i, "●", hit ? (frame % 6 < 3 ? "warn" : "dim") : "ok");
    });
    put(sx, sy + 6, "├" + "─".repeat(18) + "┤", "dim");
    put(sx, sy + 7, row, "dim");
    for (let c = 0; c < 16; c++) {
      const wave = (Math.sin(c * 0.7 + t * 2) + 1) / 2;
      const spike = alarm ? hash(c + f10) : 0;
      const level = Math.min(7, Math.floor((wave * 0.6 + spike * 0.4) * 7.99));
      set(sx + 2 + c, sy + 7, SPARK[level] as string, alarm && spike > 0.6 ? "warn" : "grey");
    }
    put(sx, sy + 8, "└" + "─".repeat(18) + "┘", "dim");
    for (let r = 9; r <= 11; r++) {
      set(sx + 6, sy + r, "║", "dim");
      set(sx + 13, sy + r, "║", "dim");
    }
    put(sx + 3, sy + 12, "═══╩══════╩═══", "dim");

    // Invasor, monitor e mesa.
    const recoil = t > 6.2 && t < 8.6 ? 1 : 0;
    const hx = 16 - recoil;
    sprite(hx, 13, HACKER, "body");
    set(hx + 4, 15, "•", "light");
    set(hx + 7, 15, "•", "light");
    const typing = t > 0.5 && t < 6.2;
    set(28, 19, typing && frame % 4 < 2 ? "▀" : "▄", "body");
    put(30, 14, "┌───────┐", "dim");
    for (let r = 15; r <= 17; r++) {
      put(30, r, "│       │", "dim");
      for (let c = 31; c <= 37; c++) {
        if (hash(r * 13 + c + f10 * 0.37) < 0.55)
          set(c, r, "01<>/{}$"[Math.floor(hash(r * 7 + c + f10) * 8)] as string, alarm ? "warn" : "grey");
      }
    }
    put(30, 18, "└───┬───┘", "dim");
    put(29, 19, "▄▄▄▄▄▄▄▄▄▄", "dim");
    put(28, 20, "▀▀▀▀▀▀▀▀▀▀▀▀▀", "floor");
    for (let r = 21; r <= 24; r++) {
      set(29, r, "│", "floor");
      set(39, r, "│", "floor");
    }
    if (t > 2.6 && t < 6.3) typed(26, 11, "> forçando o login…", (t - 2.6) * 14, "light");
    if (t >= 6.3 && t < 8.6) typed(26, 11, "> conexão recusada", (t - 6.3) * 22, "warn");
    if (t > 6.6 && t < 8.6) put(hx + 5, 12, "?!", "light");

    // Ataque: pacotes que saem do monitor; batem no escudo e desfazem-se.
    for (let k = 0; ; k++) {
      const spawn = 4.6 + k * 0.075;
      if (spawn > 7.4) break;
      if (t < spawn) continue;
      const text = PAYLOADS[Math.floor(hash(k + 99) * PAYLOADS.length)] as string;
      const y = 15 + Math.floor(hash(k) * 5);
      const speed = 11 * (1 + hash(k + 7) * 0.3);
      const hitAt = spawn + (52 - (text.length - 1) - 40) / speed;
      if (t < hitAt) {
        put(40 + (t - spawn) * speed, y, text, hash(k + 3) < 0.25 ? "warn" : "light");
      } else {
        const age = t - hitAt;
        if (age > 0.45) continue;
        for (let j = 0; j < 4; j++) {
          set(
            52 - age * (6 + hash(k * 5 + j) * 14),
            y + (hash(k * 3 + j) - 0.5) * age * 10,
            age < 0.12 ? "*" : age < 0.25 ? "+" : age < 0.35 ? "·" : ".",
            age < 0.2 ? "hot" : "blood",
          );
        }
      }
    }

    // Profanus: emerge da sombra, salta por cima do invasor e aterra.
    if (t >= 4.6) {
      if (t < 5.1) {
        sprite(7, 5, GUARD, "ember", (t - 4.6) / 0.5, frame);
      } else {
        const u = ease((t - 5.1) / 0.5);
        if (u < 1) {
          for (let g = 3; g >= 1; g--) {
            const ghost = u - g * 0.08;
            if (ghost > 0) {
              const p = guardPos(ghost);
              sprite(p.x, p.y, GUARD, "blood");
            }
          }
        }
        const p = guardPos(u);
        const gx = Math.round(p.x);
        const gy = Math.round(p.y);
        sprite(gx, gy, GUARD, "ember");
        const eye = t > 7.6 && t < 7.72 ? "-" : "●";
        set(gx + 3, gy + 1, eye, "white");
        set(gx + 5, gy + 1, eye, "white");
        set(gx + 4, gy + 3, "P", "white");
      }
    }

    // Escudo.
    if (t >= 5.55) {
      const grow = clamp((t - 5.55) / 0.15) * 3.5;
      const attack = t < 7.8;
      SHIELD_OFF.forEach((off, i) => {
        if (Math.abs(i - 3) > grow) return;
        set(53 + off, 18 + i, SHIELD_GLYPH[i] as string, (frame + i) % 6 < 3 ? "hot" : "ember");
        if (attack && hash(i + f10 * 0.31) > 0.45) set(52 + off, 18 + i, "·", "blood");
      });
    }

    if (t > 6.0 && t < 8.6 && !(t < 6.2 && frame % 2)) {
      put(44, 12, "┌───────────────┐", "ember");
      put(44, 13, "│               │", "ember");
      put(46, 13, "ACESSO NEGADO", "hot");
      put(44, 14, "└───────────────┘", "ember");
    }

    let caption: [number, string] = CAPTIONS[0] as [number, string];
    for (const entry of CAPTIONS) if (t >= entry[0]) caption = entry;
    typed(2, 27, caption[1], (t - caption[0]) * 40, "grey");
  };

  const renderGrid = (alpha: number) => {
    const f = Math.min(W / (COLS * 0.6), H / (ROWS * 1.12));
    const cw = f * 0.6;
    const ch = f * 1.12;
    const ox = (W - cw * COLS) / 2;
    const oy = (H - ch * ROWS) / 2;

    // Luz do ecrã do sistema: é ela que projecta a sombra na parede.
    const lx = ox + 84 * cw;
    const ly = oy + 16 * ch;
    const glow = ctx.createRadialGradient(lx, ly, 0, lx, ly, W * 0.6);
    glow.addColorStop(0, "rgba(244,243,238,0.06)");
    glow.addColorStop(1, "rgba(244,243,238,0)");
    ctx.globalAlpha = alpha;
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    ctx.font = `500 ${f}px ${font}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const key of KEYS) {
      ctx.fillStyle = C[key];
      for (let i = 0; i < chars.length; i++) {
        if (cols[i] !== key) continue;
        const glyph = chars[i] as string;
        const x = ox + (i % COLS) * cw;
        const y = oy + Math.floor(i / COLS) * ch;
        const w = cw + 0.5;
        const h = ch + 0.5;
        if (glyph === "█") ctx.fillRect(x, y, w, h);
        else if (glyph === "▀") ctx.fillRect(x, y, w, h / 2);
        else if (glyph === "▄") ctx.fillRect(x, y + ch / 2, w, h / 2);
        else if (glyph === "▌") ctx.fillRect(x, y, w / 2, h);
        else if (glyph === "▐") ctx.fillRect(x + cw / 2, y, w / 2, h);
        else ctx.fillText(glyph, x + cw / 2, y + ch / 2);
      }
    }
  };

  const renderReport = (t: number, alpha: number) => {
    const fp = Math.max(9, Math.min(14, W / (46 * 0.6), H / (17 * 1.5)));
    ctx.font = `500 ${fp}px ${font}`;
    const cw = ctx.measureText("M").width;
    const pad = cw * 2;
    const lh = fp * 1.5;
    const pw = 40 * cw + pad * 2;
    const ph = REPORT.length * lh + pad * 2;
    const px = Math.round((W - pw) / 2);
    const py = Math.round((H - ph) / 2);
    const open = ease((t - 8.6) / 0.5);
    const shown = ph * open;

    ctx.globalAlpha = alpha * 0.55;
    ctx.fillStyle = "#000";
    ctx.fillRect(px + 6, py + 8, pw, shown);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = PAPER;
    ctx.fillRect(px, py, pw, shown);

    ctx.save();
    ctx.beginPath();
    ctx.rect(px, py, pw, shown);
    ctx.clip();
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    let budget = Math.floor((t - 9.1) * 130);
    let cursor: [number, number] | null = null;
    REPORT.forEach((line, r) => {
      const y = py + pad + r * lh + lh / 2;
      let col = 0;
      for (const [text, color, bold] of line) {
        const glyphs = Array.from(text);
        const n = Math.max(0, Math.min(glyphs.length, budget));
        if (n > 0) {
          ctx.font = `${bold ? 700 : 500} ${fp}px ${font}`;
          ctx.fillStyle = color;
          ctx.fillText(glyphs.slice(0, n).join(""), px + pad + col * cw, y);
        }
        budget -= glyphs.length;
        col += glyphs.length;
        if (budget < 0 && !cursor) cursor = [px + pad + (col + budget) * cw, y];
      }
      if (budget >= 0 && line.length === 0) budget -= 1;
    });
    if (cursor && t > 9.1 && Math.floor(t * 3) % 2 === 0) {
      ctx.fillStyle = C.ember;
      ctx.fillRect(cursor[0], cursor[1] - lh * 0.35, cw * 0.6, lh * 0.7);
    }

    if (t > 12.7) {
      const pop = 1 + 0.5 * Math.max(0, 1 - (t - 12.7) / 0.15);
      // Zona livre à direita das linhas 4–6 (valores acabam antes da col. 27).
      ctx.translate(px + pad + 34 * cw, py + pad + 5 * lh + lh / 2);
      ctx.rotate(-0.16);
      ctx.scale(pop, pop);
      const sf = fp * 1.15;
      ctx.font = `800 ${sf}px ${font}`;
      const label = "BLOQUEADO";
      const lw = ctx.measureText(label).width;
      ctx.globalAlpha = alpha * 0.9;
      ctx.strokeStyle = C.ember;
      ctx.lineWidth = 2;
      ctx.strokeRect(-lw / 2 - sf * 0.5, -sf * 0.85, lw + sf, sf * 1.7);
      ctx.fillStyle = C.ember;
      ctx.textAlign = "center";
      ctx.fillText(label, 0, 0);
    }
    ctx.restore();

    if (open < 1) {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = "#d9d5c7";
      ctx.fillRect(px - 4, py + shown - 3, pw + 8, 6);
    }
  };

  const draw = (t: number) => {
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, W, H);
    const fade = t < 0.4 ? t / 0.4 : t > 15.4 ? (LOOP - t) / 0.6 : 1;
    scene(t);
    renderGrid(fade * (t > 8.6 ? 1 - 0.72 * ease((t - 8.6) / 0.4) : 1));
    if (t > 8.6) renderReport(t, fade);
    ctx.globalAlpha = 1;
  };

  const tick = (now: number) => {
    raf = requestAnimationFrame(tick);
    if (now - lastDraw < 33) return;
    lastDraw = now;
    draw(((now - t0) / 1000) % LOOP);
  };
  const stop = () => {
    if (raf) pausedAt = performance.now();
    cancelAnimationFrame(raf);
    raf = 0;
  };
  const start = () => {
    stop();
    if (!W || !H) return;
    if (motion.matches) draw(13.6);
    else if (visible && !document.hidden) {
      if (pausedAt) t0 += performance.now() - pausedAt;
      pausedAt = 0;
      raf = requestAnimationFrame(tick);
    }
  };

  const resize = () => {
    const box = canvas.getBoundingClientRect();
    const nw = Math.round(box.width);
    const nh = Math.round(box.height);
    if (!nw || !nh || (nw === W && nh === H)) return;
    W = nw;
    H = nh;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    font = getComputedStyle(canvas).fontFamily || "monospace";
    lastDraw = 0;
    start();
  };

  const restart = () => {
    t0 = performance.now();
    lastDraw = 0;
  };

  const sizes = new ResizeObserver(resize);
  sizes.observe(canvas);
  const seen = new IntersectionObserver(([entry]) => {
    const next = entry?.isIntersecting ?? true;
    if (next === visible) return;
    visible = next;
    start();
  });
  seen.observe(canvas);
  canvas.addEventListener("pointerdown", restart);
  document.addEventListener("visibilitychange", start);
  motion.addEventListener("change", start);
  resize();

  return () => {
    stop();
    sizes.disconnect();
    seen.disconnect();
    canvas.removeEventListener("pointerdown", restart);
    document.removeEventListener("visibilitychange", start);
    motion.removeEventListener("change", start);
  };
}

