import type { MetadataRoute } from 'next';
import { absoluteUrl } from '@/lib/site';

/**
 * Sitemap — só a superfície pública que existe.
 *
 * Landing, /precos, /docs, /git-consolida e as três páginas institucionais (/seguranca,
 * /privacidade, /termos) são as indexáveis. Tudo o que exige sessão (console,
 * alvos, runs, achados, login, registro) fica de fora: um crawler ali só
 * encontraria redirects ou dados de outra conta.
 *
 * Sem `lastModified`: a data do build mudaria todas as páginas juntas, e um
 * lastmod que não acompanha o conteúdo ensina o Google a ignorá-lo.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: absoluteUrl('/'), changeFrequency: 'weekly', priority: 1 },
    { url: absoluteUrl('/precos'), changeFrequency: 'monthly', priority: 0.8 },
    { url: absoluteUrl('/docs'), changeFrequency: 'weekly', priority: 0.6 },
    { url: absoluteUrl('/git-consolida'), changeFrequency: 'monthly', priority: 0.6 },
    { url: absoluteUrl('/seguranca'), changeFrequency: 'yearly', priority: 0.3 },
    { url: absoluteUrl('/privacidade'), changeFrequency: 'yearly', priority: 0.2 },
    { url: absoluteUrl('/termos'), changeFrequency: 'yearly', priority: 0.2 },
  ];
}
