import type { MetadataRoute } from 'next';
import { publicBaseUrl } from '@/lib/site';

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
 * O host vem de `publicBaseUrl()` (lib/site.ts). As institucionais (/seguranca, /privacidade,
 * /termos) e /llms.txt caem no allow '/'; o sitemap lista as seis paginas publicas.
 */
export default function robots(): MetadataRoute.Robots {
  const base = publicBaseUrl().origin;
  const privatePaths = [
    '/api/',
    '/runs/',
    '/findings/',
    '/assets',
    '/dashboard',
    '/creditos',
    '/admin',
    '/lab/',
    '/p/',
    '/login',
    '/registro',
    '/redefinir',
    '/.well-known/',
  ];
  return {
    rules: [
      {
        userAgent: ['Googlebot', 'Bingbot', 'DuckDuckBot', 'YandexBot'],
        allow: '/',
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
