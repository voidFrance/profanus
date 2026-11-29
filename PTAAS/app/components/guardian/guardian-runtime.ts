/**
 * Ponte tipada para o módulo do Guardião (`vendor/profanus-guardian.js`).
 *
 * O módulo é do dono do projecto (cabeçalho: "desenho: Matheus") e fica
 * intocado. Desenha num canvas um atlas de poses pré-renderizadas
 * (`public/guardian/guardian.webp`, 1024×786) e, por cima, expressões
 * procedurais (olhos, boca, símbolos), piscar e respiração. Pára sozinho fora
 * do ecrã, com o separador oculto, após 20 s sem actividade e com
 * `prefers-reduced-motion`.
 *
 * É carregado por import dinâmico, só no browser e só quando um Guardião é
 * montado: não pesa no primeiro paint e não precisa de <script> externo
 * (a CSP com nonce + strict-dynamic continua igual).
 */

export type GuardianPose = "neutro" | "apresentar" | "apontar" | "observar" | "alerta" | "duvida";
export type GuardianExpression = "neutro" | "alerta" | "feliz" | "duvida";
export type GuardianFacing = "left" | "right";

export interface GuardianInstance {
  readonly ready: Promise<GuardianInstance>;
  readonly loaded?: boolean;
  setPose(pose: GuardianPose, options?: { hop?: boolean }): boolean;
  setExpression(expression: GuardianExpression, options?: { ms?: number }): boolean;
  destroy(): void;
}

export interface GuardianMountOptions {
  size: number;
  pose: GuardianPose;
  facing: GuardianFacing;
  src: string;
}

export interface ProfanusGuardianApi {
  readonly version: string;
  readonly poses: readonly GuardianPose[];
  readonly expressions: readonly GuardianExpression[];
  readonly sectionPose: Readonly<Record<string, GuardianPose>>;
  readonly aspect: number;
  mount(element: HTMLElement, options: GuardianMountOptions): GuardianInstance;
}

declare global {
  interface Window {
    ProfanusGuardian?: ProfanusGuardianApi;
  }
}

export const GUARDIAN_ATLAS_SRC = "/guardian/guardian.webp";

let runtime: Promise<ProfanusGuardianApi | null> | null = null;

/** Carrega o módulo uma vez; `null` se falhar (o placeholder estático fica). */
export function loadGuardianRuntime(): Promise<ProfanusGuardianApi | null> {
  if (!runtime) {
    runtime = import("./vendor/profanus-guardian.js")
      .then(() => window.ProfanusGuardian ?? null)
      .catch(() => null);
  }
  return runtime;
}

/* ------------------------------------------------------------------ */
/* Geometria do atlas — espelho da tabela interna do módulo, usada só   */
/* para o placeholder em CSS (SSR, sem JS) e para centrar a cabeça.     */
/* ------------------------------------------------------------------ */

export const GUARDIAN_ATLAS = { w: 1024, h: 786 } as const;
/** Caixa lógica de cada pose no módulo (largura × altura). */
export const GUARDIAN_BOX = { w: 344, h: 372 } as const;

interface SpriteMeta {
  /** recorte no atlas */
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** 1 = desenhado a olhar para a direita (o módulo espelha para `left`) */
  readonly facing: 0 | 1;
  /** centro dos olhos, em px do recorte (média dos `eyes` da tabela do módulo) */
  readonly eyeX: number;
  readonly eyeY: number;
}

const SPRITES = {
  frente: { x: 0, y: 368, w: 250, h: 340, facing: 0, eyeX: 149, eyeY: 122 },
  tresq: { x: 252, y: 368, w: 196, h: 325, facing: 1, eyeX: 144, eyeY: 100 },
  apresentar: { x: 0, y: 0, w: 288, h: 366, facing: 1, eyeX: 135, eyeY: 116 },
  pensar: { x: 290, y: 0, w: 264, h: 356, facing: 1, eyeX: 189, eyeY: 115 },
  saltar: { x: 556, y: 0, w: 338, h: 349, facing: 1, eyeX: 234, eyeY: 106 },
} as const satisfies Record<string, SpriteMeta>;

const POSE_SPRITE: Record<GuardianPose, keyof typeof SPRITES> = {
  neutro: "frente",
  alerta: "frente",
  apresentar: "apresentar",
  apontar: "saltar",
  observar: "tresq",
  duvida: "pensar",
};

export interface SpriteLayout {
  /** px, relativos à caixa de altura `size` */
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly bgWidth: number;
  readonly bgHeight: number;
  readonly bgX: number;
  readonly bgY: number;
  readonly flip: boolean;
  /** deslocamento horizontal que centra os olhos na caixa (px) */
  readonly eyeShift: number;
  /** altura dos olhos a partir do topo da caixa (px) */
  readonly eyeTop: number;
}

/** Mesma conta que o fallback CSS do módulo, para o placeholder coincidir. */
export function spriteLayout(pose: GuardianPose, size: number, facing: GuardianFacing): SpriteLayout {
  const s = SPRITES[POSE_SPRITE[pose]];
  const k = size / GUARDIAN_BOX.h;
  const n = Math.round((GUARDIAN_BOX.w - s.w) / 2);
  const o = GUARDIAN_BOX.h - s.h - 2;
  const flip = s.facing === 1 && facing === "left";
  const eyeBoxX = flip ? GUARDIAN_BOX.w - (n + s.eyeX) : n + s.eyeX;
  return {
    left: n * k,
    top: o * k,
    width: s.w * k,
    height: s.h * k,
    bgWidth: GUARDIAN_ATLAS.w * k,
    bgHeight: GUARDIAN_ATLAS.h * k,
    bgX: -s.x * k,
    bgY: -s.y * k,
    flip,
    eyeShift: (GUARDIAN_BOX.w / 2 - eyeBoxX) * k,
    eyeTop: (o + s.eyeY) * k,
  };
}

export function guardianWidth(size: number): number {
  return Math.round((size * GUARDIAN_BOX.w) / GUARDIAN_BOX.h);
}
