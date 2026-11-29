/** O motor grava o token cru; o seed antigo já incluía o prefixo. Aceita ambos. */
export function txtRecord(token: string): string {
  const value = token.trim();
  return value.startsWith("profanus-verify=") ? value : `profanus-verify=${value}`;
}
