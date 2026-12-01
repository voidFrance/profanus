/**
 * Linguagem de movimento — "exposed ledger": cortes secos, nada flutua.
 * smooth = continuidade espacial (reveal, painéis); snap = feedback de estado.
 * Espelha --ease-smooth / --ease-snap em app/globals.css.
 */
export const EASE_SMOOTH = [0.22, 1, 0.36, 1] as const;
export const EASE_SNAP = [0.34, 1.56, 0.64, 1] as const;

/** Durações em segundos (Motion). */
export const DUR = { press: 0.09, hover: 0.14, reveal: 0.24, panel: 0.36 } as const;

/** Atraso entre irmãos num reveal escalonado. */
export const STAGGER = 0.03;
