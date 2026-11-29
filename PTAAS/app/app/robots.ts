import type { MetadataRoute } from 'next';

/**
 * robots.txt.
 *
 * Raciocinio, para ficar escrito:
 * - as paginas publicas (landing, /precos, /docs) sao para indexar: e por onde chega quem procura o produto;
 * - /api/, /runs/, /findings/, /assets, /dashboard, /login e /registo sao conteudo por conta ou
 *   passos de autenticacao: um crawler ai so server para copiar dados de clientes ou indexar ecras
 *   vazios, por isso Disallow;
 * - os agentes de IA declarados (GPTBot, ClaudeBot, CCBot, PerplexityBot, Bytespider, ...) ficam
 *   FORA das paginas privadas e levam crawlDelay: a informacao ja e publica na landing, e o
 *   orcamento de pedidos e para clientes;
 * - Google-Extended e Applebot-Extended nao sao crawlers de indexacao, sao flags de treino:
 *   permitem a landing e negam o resto.
 *
 * O default do host acompanha `PROFANUS_BASE_URL` (docs/OPERACAO.md §3). O sitemap so lista
 * rotas que existem: /, /precos e /docs.
 */
export default function robots(): MetadataRoute.Robots {
  const base = process.env.PROFANUS_BASE_URL ?? 'https://profanus.security';
  const privatePaths = [
    '/api/',
    '/runs/',
    '/findings/',
    '/assets',
    '/dashboard',
    '/login',
    '/registro',
    '/.well-known/',
  ];
  return {
    rules: [
      {
        userAgent: ['Googlebot', 'Bingbot', 'DuckDuckBot', 'YandexBot'],
        allow: ['/', '/precos', '/docs'],
        disallow: privatePaths,
      },
      {
        userAgent: 'Applebot',
        allow: '/',
        disallow: ['/api/', '/runs/', '/findings/'],
      },
      {
        userAgent: ['GPTBot', 'ChatGPT-User', 'OAI-SearchBot', 'ClaudeBot', 'Claude-Web',
          'CCBot', 'PerplexityBot', 'Bytespider', 'Amazonbot', 'meta-externalagent',
          'Cohere-ai', 'Diffbot', 'YouBot', 'Timpibot'],
        allow: ['/', '/precos', '/docs'],
        disallow: privatePaths,
        crawlDelay: 10,
      },
      {
        userAgent: ['Google-Extended', 'Applebot-Extended'],
        allow: ['/', '/precos', '/docs'],
        disallow: ['/api/', '/runs/', '/findings/'],
        crawlDelay: 10,
      },
      {
        userAgent: '*',
        allow: '/',
        disallow: privatePaths,
        crawlDelay: 2,
      },
    ],
    sitemap: base + '/sitemap.xml',
    host: base,
  };
}
