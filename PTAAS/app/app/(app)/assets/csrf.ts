/**
 * CSRF: a rota aceita same-origin (Origin/Sec-Fetch-Site) e, sem esses cabeçalhos,
 * double-submit. O fetch same-origin já envia os dois primeiros; o token só vai
 * quando o cookie existe, para o caso de o browser omitir a origem.
 */
export function csrfHeaders(): Record<string, string> {
  const match = /(?:^|;\s*)__Host-csrf=([^;]*)/.exec(document.cookie);
  const token = match?.[1];
  return token ? { "x-csrf-token": decodeURIComponent(token) } : {};
}
