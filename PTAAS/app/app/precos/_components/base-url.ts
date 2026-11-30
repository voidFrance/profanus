/**
 * Origem pública das páginas novas. O layout raiz usa um placeholder
 * (`profanus.example`); aqui seguimos a mesma fonte do sitemap/robots para que
 * canonical e Open Graph apontem para o domínio realmente servido.
 */
export function publicBaseUrl(): URL {
  const raw = process.env.PROFANUS_BASE_URL ?? "https://profanus.com.br";
  try {
    return new URL(raw);
  } catch {
    return new URL("https://profanus.com.br");
  }
}
