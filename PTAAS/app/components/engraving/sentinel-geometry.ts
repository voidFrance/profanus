/**
 * Geometria da Sentinela, em unidades de desenho (600 × 800).
 * Figura original: encapuzada, cabeça baixa, palma erguida (acesso negado),
 * coroa de arame farpado e estola bordada com hexadecimal.
 *
 * Cada região tem um "escuro" (0 = papel, 1 = tinta cheia): o gravador
 * transforma esse mapa de tons em hachura de espessura variável.
 */

export const DESIGN_W = 600;
export const DESIGN_H = 800;

export interface Region {
  d: string;
  /** escuro da região (0..1) */
  tone: number;
  /** contorno a tinta */
  outline?: boolean;
}

/* ------------------------------------------------------------------ */
/* Silhueta (ordem = ordem de pintura do mapa de tons)                 */
/* ------------------------------------------------------------------ */

export const MANTLE =
  "M 318 196 C 330 150 400 128 446 160 C 478 182 488 236 484 300 C 482 350 500 400 530 440 " +
  "C 566 492 578 600 572 700 C 570 740 556 770 548 792 L 470 784 L 420 796 L 360 786 L 300 798 " +
  "L 240 788 L 190 796 L 150 784 C 120 720 96 640 96 580 C 96 520 108 486 130 466 " +
  "C 160 440 220 420 268 408 C 290 360 300 260 318 196 Z";

export const SLEEVE =
  "M 104 500 C 100 446 126 392 158 352 C 168 338 180 332 192 330 L 230 332 " +
  "C 240 362 254 394 276 424 C 258 456 214 476 172 504 C 146 520 112 518 104 500 Z";

/** Dobra que pende do braço (o pano que cai, como na gravura clássica). */
export const SLEEVE_DRAPE =
  "M 104 500 C 86 560 70 640 84 700 C 92 730 110 748 128 760 C 132 700 136 620 150 560 " +
  "C 156 536 166 518 172 504 C 146 520 112 518 104 500 Z";

export const HAND =
  "M 190 334 C 182 312 172 292 168 268 L 158 214 C 155 200 172 198 174 210 L 180 256 " +
  "L 178 186 C 177 172 195 171 195 185 L 195 252 L 199 174 C 200 160 218 161 216 175 " +
  "L 211 253 L 221 191 C 223 178 240 182 237 195 L 226 262 C 234 266 244 254 252 246 " +
  "C 260 238 272 246 266 258 C 258 274 246 290 238 304 C 234 314 232 324 230 334 Z";

export const HOOD_OPENING =
  "M 330 210 C 360 186 430 188 452 222 C 470 256 466 330 450 372 C 436 400 400 410 372 404 " +
  "C 340 396 322 360 318 320 C 314 280 316 236 330 210 Z";

export const FACE =
  "M 356 238 C 374 224 410 226 424 246 C 438 270 434 314 418 342 C 404 362 382 368 366 356 " +
  "C 348 342 340 302 342 272 C 343 258 347 246 356 238 Z";

/** Planos de luz do rosto (testa, nariz, maçã, queixo). */
export const FACE_LIGHT = [
  "M 360 246 C 376 236 404 236 418 250 C 404 256 378 258 360 252 Z",
  "M 390 262 C 394 280 398 300 400 316 C 396 322 388 322 384 318 C 386 300 388 280 390 262 Z",
  "M 352 292 C 360 288 370 292 372 302 C 366 314 356 312 352 304 Z",
  "M 372 346 C 382 340 398 342 404 348 C 396 358 382 360 372 352 Z",
];

export const CHEST =
  "M 352 392 C 380 404 420 404 446 392 L 452 480 C 420 500 380 500 346 482 Z";

export const STOLE_LEFT = "M 324 396 L 360 404 L 334 794 L 296 790 Z";
export const STOLE_RIGHT = "M 432 404 L 468 396 L 526 780 L 490 788 Z";

/** Ordem de pintura do mapa de tons. */
/** Órbitas dos olhos: a sombra funda sob a testa. */
export const EYE_SOCKETS =
  "M 354 274 C 372 264 420 264 430 276 C 424 296 370 298 354 288 Z";

export const REGIONS: Region[] = [
  { d: MANTLE, tone: 0.18, outline: true },
  { d: SLEEVE_DRAPE, tone: 0.4, outline: true },
  { d: SLEEVE, tone: 0.17, outline: true },
  { d: HOOD_OPENING, tone: 0.96, outline: true },
  { d: CHEST, tone: 0.74 },
  { d: STOLE_LEFT, tone: 0.06, outline: true },
  { d: STOLE_RIGHT, tone: 0.12, outline: true },
  { d: FACE, tone: 0.5, outline: true },
  { d: EYE_SOCKETS, tone: 0.86 },
  { d: HAND, tone: 0.1, outline: true },
];

export const FACE_LIGHT_TONE = 0.18;

/** Silhueta completa (para recorte e para ocultar a auréola atrás). */
export const SILHOUETTE = [MANTLE, SLEEVE, SLEEVE_DRAPE, HAND];

/* ------------------------------------------------------------------ */
/* Dobras: sombras que o mapa de tons soma (traço grosso, desfocado)   */
/* ------------------------------------------------------------------ */

export interface Fold {
  d: string;
  /** escuro somado */
  depth: number;
  /** largura em unidades de desenho */
  width: number;
}

export const FOLDS: Fold[] = [
  // manto, lado esquerdo (sob o braço)
  { d: "M 150 520 C 140 600 138 690 146 780", depth: 0.38, width: 16 },
  { d: "M 210 470 C 214 560 222 680 226 788", depth: 0.32, width: 14 },
  { d: "M 262 440 C 268 540 276 680 282 792", depth: 0.36, width: 14 },
  // manto, lado direito (na sombra)
  { d: "M 486 470 C 480 560 474 680 470 782", depth: 0.36, width: 18 },
  { d: "M 528 492 C 540 580 548 680 542 776", depth: 0.42, width: 16 },
  { d: "M 432 520 C 438 620 444 700 450 790", depth: 0.28, width: 12 },
  // panejamento do peito (cowl)
  { d: "M 300 470 C 350 520 420 524 476 470", depth: 0.34, width: 14 },
  { d: "M 290 560 C 356 612 432 604 486 544", depth: 0.28, width: 12 },
  // manga
  { d: "M 128 484 C 136 430 150 390 168 356", depth: 0.55, width: 12 },
  { d: "M 182 470 C 190 420 200 380 214 348", depth: 0.5, width: 10 },
  { d: "M 156 492 C 166 440 178 396 194 350", depth: 0.3, width: 6 },
  { d: "M 250 430 C 236 400 226 372 222 344", depth: 0.45, width: 9 },
  { d: "M 232 450 C 236 410 238 380 230 350", depth: 0.4, width: 10 },
  // pano que pende
  { d: "M 96 560 C 92 620 96 690 112 744", depth: 0.4, width: 12 },
  // pescoço e capuz
  { d: "M 340 200 C 330 260 326 330 340 390", depth: 0.3, width: 14 },
  { d: "M 470 230 C 476 300 476 360 494 420", depth: 0.36, width: 16 },
  // mão: lado direito de cada dedo, polegar e pulso na sombra
  { d: "M 172 216 L 178 256", depth: 0.7, width: 9 },
  { d: "M 192 190 L 193 252", depth: 0.7, width: 9 },
  { d: "M 213 180 L 209 252", depth: 0.7, width: 9 },
  { d: "M 233 200 L 225 260", depth: 0.75, width: 9 },
  { d: "M 262 258 C 252 278 242 292 236 306", depth: 0.75, width: 11 },
  { d: "M 196 324 L 228 326", depth: 0.7, width: 12 },
  { d: "M 178 300 C 196 314 216 314 232 300", depth: 0.35, width: 14 },
  // cabeça: o lado direito do rosto na sombra
  { d: "M 424 250 C 432 290 428 320 414 346", depth: 0.3, width: 12 },
];

/** Traços finos a tinta (pregas, linhas da palma, olhos fechados). */
export const DETAILS: string[] = [
  // linhas da palma (duas, curtas)
  "M 182 284 C 194 280 206 282 216 288",
  "M 196 316 C 200 304 204 294 210 286",
  // olhos fechados e boca
  "M 362 282 C 370 286 378 286 384 282",
  "M 402 282 C 408 286 416 286 422 280",
  "M 378 334 C 388 338 398 336 406 330",
  // pregas do manto
  "M 160 560 C 156 640 158 700 164 770",
  "M 240 520 C 246 600 250 700 254 780",
  "M 506 520 C 512 600 516 690 512 770",
  "M 312 476 C 360 510 420 512 464 478",
  "M 140 470 C 150 420 166 384 184 352",
  "M 210 456 C 214 410 222 378 230 352",
];

/* ------------------------------------------------------------------ */
/* Coroa de arame farpado                                              */
/* ------------------------------------------------------------------ */

export const CROWN = { cx: 390, cy: 194, rx: 94, ry: 26, rot: -0.12 };

/* ------------------------------------------------------------------ */
/* Cibersegurança: auréola, palma, ataques                             */
/* ------------------------------------------------------------------ */

export const HALO = { cx: 392, cy: 262, r: 156 };
export const PALM = { x: 206, y: 236 };
export const EYES: ReadonlyArray<[number, number]> = [
  [373, 284],
  [412, 284],
];

export const HALO_TEXT =
  " · POSSE COMPROVADA · ACESSO NEGADO · PROVA SELADA · SOMENTE LEITURA · POSSE COMPROVADA · ACESSO NEGADO · PROVA SELADA · SOMENTE LEITURA";

export const ATTACKS: ReadonlyArray<string> = [
  "' OR 1=1--",
  "../../etc/passwd",
  "<script>alert(1)",
  "GET /admin",
  "tenant_id=ten_99281a",
  "0x41414141",
  "${jndi:ldap://x}",
  "nmap -sS -p-",
  "SELECT * FROM users",
  "Authorization: none",
];

/** Bordado hexadecimal da estola. */
export const STOLE_HEX = "4F 52 47 5F 49 44 3D 24 53 45 53 53 49 4F 4E 20 52 4C 53 20 E2 9C 93 ";
