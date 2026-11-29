import type { MetadataRoute } from 'next';

/**
 * Sitemap — só a superfície pública que existe.
 *
 * A landing, /precos e /docs são as três páginas indexáveis. Tudo o que exige
 * sessão (console, alvos, runs, achados, login, registo) fica de fora: um
 * crawler ali só encontraria redirects ou dados de outra conta.
 *
 * O default acompanha o domínio servido em produção (docs/OPERACAO.md §3):
 * `PROFANUS_BASE_URL` é a fonte de verdade e deve ser o domínio real.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.PROFANUS_BASE_URL ?? 'https://profanus.security';
  const now = new Date();
  return [
    { url: base + '/', lastModified: now, changeFrequency: 'weekly', priority: 1 },
    { url: base + '/precos', lastModified: now, changeFrequency: 'monthly', priority: 0.8 },
    { url: base + '/docs', lastModified: now, changeFrequency: 'weekly', priority: 0.6 },
  ];
}
