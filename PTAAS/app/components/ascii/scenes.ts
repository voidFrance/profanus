/**
 * Cenas vetoriais do motor ASCII: cada forma é uma função de distância
 * assinada (SDF) em 3D. A geometria é matemática — não há pixels nem
 * malha —, por isso escala para qualquer grade sem serrilhar.
 *
 * Regra de desempenho: zero alocação. As funções devolvem um número e
 * escrevem o material no objeto mutável `HIT`.
 */

export type SceneName = "orb" | "torus" | "shield" | "morph";

/** Material da última avaliação: 0 = metal, 1 = brasa (acento). */
export const HIT = { mat: 0 };

const TAU = Math.PI * 2;

function len2(x: number, y: number): number {
  return Math.sqrt(x * x + y * y);
}

function len3(x: number, y: number, z: number): number {
  return Math.sqrt(x * x + y * y + z * z);
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(a: number, b: number, v: number): number {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Caixa 2D com cantos arredondados. */
function sdBox2(x: number, y: number, bx: number, by: number, r: number): number {
  const qx = Math.abs(x) - bx + r;
  const qy = Math.abs(y) - by + r;
  const ox = qx > 0 ? qx : 0;
  const oy = qy > 0 ? qy : 0;
  return len2(ox, oy) + Math.min(Math.max(qx, qy), 0) - r;
}

/** Segmento 2D (traço com espessura `r`). */
function sdSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  r: number,
): number {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const h = clamp((pax * bax + pay * bay) / (bax * bax + bay * bay), 0, 1);
  return len2(pax - bax * h, pay - bay * h) - r;
}

/** Extrusão de uma SDF 2D com meia-espessura `h` no eixo z. */
function extrude(d2: number, z: number, h: number): number {
  const wx = d2;
  const wy = Math.abs(z) - h;
  const ox = wx > 0 ? wx : 0;
  const oy = wy > 0 ? wy : 0;
  return Math.min(Math.max(wx, wy), 0) + len2(ox, oy);
}

/* ------------------------------------------------------------------ */
/* Formas                                                              */
/* ------------------------------------------------------------------ */

/** Orbe: esfera com bandas de latitude que correm (o "olho" do herói). */
export function sdOrb(x: number, y: number, z: number, t: number): number {
  const r = len3(x, y, z);
  const lat = Math.atan2(y, len2(x, z));
  const lon = Math.atan2(z, x);
  const bands = Math.sin(lat * 9 - t * 1.4) * 0.035;
  const ripple = Math.sin(lon * 6 + lat * 4 + t * 0.9) * 0.018;
  // Faixa equatorial de brasa: o anel que gira.
  HIT.mat = Math.abs(lat) < 0.1 + 0.04 * Math.sin(lon * 3 + t) ? 1 : 0;
  return r - (0.95 + bands + ripple);
}

/** Toro: dois anéis cruzados, o radar de órbita. */
export function sdTorus(x: number, y: number, z: number, t: number): number {
  const a = len2(len2(x, z) - 0.82, y) - 0.2;
  // segundo anel, inclinado 90° e mais fino, em brasa
  const ca = Math.cos(t * 0.6);
  const sa = Math.sin(t * 0.6);
  const ry = y * ca - z * sa;
  const rz = y * sa + z * ca;
  const b = len2(len2(x, ry) - 0.55, rz) - 0.09;
  if (b < a) {
    HIT.mat = 1;
    return b;
  }
  HIT.mat = 0;
  return a;
}

/** Escudo extrudido com um ✓ em relevo — o selo de posse comprovada. */
export function sdShield(x: number, y: number, z: number): number {
  // Ogiva (duas circunferências) cortada em cima + faixa reta superior.
  const vesica = Math.max(len2(x + 1.0, y - 0.45) - 1.8, len2(x - 1.0, y - 0.45) - 1.8);
  const lower = Math.max(vesica, y - 0.45);
  const upper = sdBox2(x, y - 0.66, 0.8, 0.22, 0.06);
  const body2 = Math.min(lower, upper);
  // Borda: um rebordo ligeiramente mais alto que o miolo.
  const rim2 = Math.max(body2, -(body2 + 0.1));
  // Metal escovado: estrias finas na face (mudam a normal, não a forma).
  const brushed = Math.sin(y * 34 + x * 6) * 0.006;
  const body = extrude(body2, z, 0.16) + brushed;
  const rim = extrude(rim2, z, 0.22);
  // ✓ em relevo à frente (z negativo é o lado da câmara).
  const check2 = Math.min(
    sdSegment(x, y, -0.42, 0.06, -0.1, -0.28, 0.12),
    sdSegment(x, y, -0.1, -0.28, 0.44, 0.44, 0.12),
  );
  const check = extrude(check2, z + 0.2, 0.16);
  const base = Math.min(body, rim);
  if (check < base) {
    HIT.mat = 1;
    return check;
  }
  HIT.mat = rim < body ? 1 : 0;
  return base;
}

/* ------------------------------------------------------------------ */
/* Morph                                                               */
/* ------------------------------------------------------------------ */

const MORPH_HOLD = 4.2; // s parado em cada forma
const MORPH_BLEND = 1.4; // s de transição
const MORPH_PERIOD = MORPH_HOLD + MORPH_BLEND;

/** Peso [0..1] da forma seguinte no ciclo orbe → toro → escudo → orbe. */
export function morphState(t: number): { from: number; k: number } {
  const cycle = t / MORPH_PERIOD;
  const from = Math.floor(cycle) % 3;
  const local = (cycle - Math.floor(cycle)) * MORPH_PERIOD;
  return { from, k: smoothstep(MORPH_HOLD, MORPH_PERIOD, local) };
}

let morphFrom = 0;
let morphK = 0;

/** Chamado uma vez por quadro (não por célula). */
export function prepareMorph(t: number): void {
  const s = morphState(t);
  morphFrom = s.from;
  morphK = s.k;
}

function byIndex(i: number, x: number, y: number, z: number, t: number): number {
  if (i === 0) return sdOrb(x, y, z, t);
  if (i === 1) return sdTorus(x, y, z, t);
  return sdShield(x, y, z);
}

export function sdMorph(x: number, y: number, z: number, t: number): number {
  const a = byIndex(morphFrom, x, y, z, t);
  if (morphK <= 0) return a;
  const matA = HIT.mat;
  const b = byIndex((morphFrom + 1) % 3, x, y, z, t);
  if (morphK < 0.5) HIT.mat = matA;
  // Interpolação de distâncias + leve "derretimento" a meio da transição.
  const melt = Math.sin(morphK * Math.PI) * 0.08;
  return a + (b - a) * morphK - melt;
}

/** Rotação base de cada cena (y = guinada, x = arfagem), em rad. */
export function sceneSpin(name: SceneName, t: number): { yaw: number; pitch: number } {
  switch (name) {
    case "orb":
      return { yaw: t * 0.35, pitch: 0.32 };
    case "torus":
      return { yaw: t * 0.45, pitch: 0.55 + Math.sin(t * 0.3) * 0.25 };
    case "shield":
      return { yaw: Math.sin(t * 0.55) * 0.55, pitch: Math.sin(t * 0.4) * 0.12 };
    case "morph":
      return { yaw: Math.sin(t * 0.35) * 0.9 + t * 0.12, pitch: 0.2 + Math.sin(t * 0.27) * 0.15 };
    default:
      return { yaw: (t * 0.3) % TAU, pitch: 0.3 };
  }
}

export function sceneSdf(name: SceneName): (x: number, y: number, z: number, t: number) => number {
  switch (name) {
    case "orb":
      return sdOrb;
    case "torus":
      return sdTorus;
    case "shield":
      return sdShield;
    default:
      return sdMorph;
  }
}
