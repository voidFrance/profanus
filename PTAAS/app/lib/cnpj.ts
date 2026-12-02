// CNPJ — máscara e dígitos verificadores, no formato alfanumérico da
// IN RFB 2.229/2024 (em vigor desde jul/2026): 12 posições [0-9A-Z] + 2 DV
// numéricos. O CNPJ só de dígitos é o caso particular e continua válido.
// Valor de cada posição = código ASCII − 48 (0–9 → 0–9, A → 17 … Z → 42).

export const CNPJ_LENGTH = 14;

const W1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
const W2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];

/** Só os caracteres que contam: maiúsculas e dígitos, até 14. */
export function normalizeCnpj(raw: string): string {
  return raw.toUpperCase().replace(/[^0-9A-Z]/g, "").slice(0, CNPJ_LENGTH);
}

/** Máscara progressiva 00.000.000/0000-00, aplicada à medida que se digita. */
export function formatCnpj(raw: string): string {
  const c = normalizeCnpj(raw);
  let out = c.slice(0, 2);
  if (c.length > 2) out += `.${c.slice(2, 5)}`;
  if (c.length > 5) out += `.${c.slice(5, 8)}`;
  if (c.length > 8) out += `/${c.slice(8, 12)}`;
  if (c.length > 12) out += `-${c.slice(12, 14)}`;
  return out;
}

function checkDigit(body: string, weights: number[]): number {
  let sum = 0;
  for (let i = 0; i < weights.length; i++) sum += (body.charCodeAt(i) - 48) * weights[i]!;
  const r = sum % 11;
  return r < 2 ? 0 : 11 - r;
}

/** Valida estrutura e os dois DV. Sequências repetidas (00…0, 11…1) são recusadas. */
export function isValidCnpj(raw: string): boolean {
  const c = normalizeCnpj(raw);
  if (!/^[0-9A-Z]{12}\d{2}$/.test(c)) return false;
  if (/^(.)\1+$/.test(c)) return false;
  const d1 = checkDigit(c, W1);
  if (d1 !== Number(c[12])) return false;
  return checkDigit(c, W2) === Number(c[13]);
}
