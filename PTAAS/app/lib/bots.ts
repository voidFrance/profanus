/**
 * Detecao de cliente e orcamento por cliente (ronda 07).
 *
 * Puro e sem dependencias: o middleware corre no edge, os testes correm em node.
 * Nao ha captcha: um humano nunca e incomodado; um bot leva menos orcamento e
 * um cliente sem cookie de sessao que se diz bot nao chega a tocar na BD.
 */

export type Verdict = 'human' | 'bot' | 'unknown';
export type RlClass = { max: number; windowSec: number };

export type Classification = {
  verdict: Verdict;
  score: number;
  family: string;
  reasons: string[];
};

/** Crawlers de treino / resposta de IA. Levam a familia 'ai'. */
const AI_UAS: Array<[RegExp, string]> = [
  [/gptbot/i, 'gptbot'],
  [/chatgpt-user/i, 'chatgpt-user'],
  [/oai-searchbot/i, 'oai-searchbot'],
  [/claudebot/i, 'claudebot'],
  [/claude-web/i, 'claude-web'],
  [/anthropic-ai/i, 'anthropic'],
  [/ccbot/i, 'ccbot'],
  [/perplexitybot/i, 'perplexitybot'],
  [/google-extended/i, 'google-extended'],
  [/bytespider/i, 'bytespider'],
  [/amazonbot/i, 'amazonbot'],
  [/applebot-extended/i, 'applebot-extended'],
  [/meta-externalagent/i, 'meta-externalagent'],
  [/cohere-ai/i, 'cohere'],
  [/diffbot/i, 'diffbot'],
  [/youbot/i, 'youbot'],
  [/timpibot/i, 'timpibot'],
];

/** Motores de busca classicos: bem-vindos, com orcamento de bot. */
const SEARCH_UAS: Array<[RegExp, string]> = [
  [/googlebot/i, 'googlebot'],
  [/bingbot/i, 'bingbot'],
  [/duckduckbot/i, 'duckduckbot'],
  [/yandexbot/i, 'yandexbot'],
  [/applebot/i, 'applebot'],
];

/** Clientes automatizados: headless, bibliotecas HTTP, scrapers. */
const AUTOMATED_UAS: Array<[RegExp, string]> = [
  [/headlesschrome/i, 'headless-chrome'],
  [/headless/i, 'headless'],
  [/puppeteer/i, 'puppeteer'],
  [/playwright/i, 'playwright'],
  [/selenium/i, 'selenium'],
  [/phantomjs/i, 'phantomjs'],
  [/scrapy/i, 'scrapy'],
  [/python-requests/i, 'python-requests'],
  [/python\/3/i, 'python'],
  [/aiohttp/i, 'aiohttp'],
  [/httpx/i, 'httpx'],
  [/axios/i, 'axios'],
  [/node-fetch/i, 'node-fetch'],
  [/undici/i, 'undici'],
  [/go-http-client/i, 'go-http'],
  [/okhttp/i, 'okhttp'],
  [/java\//i, 'java'],
  [/curl\//i, 'curl'],
  [/wget/i, 'wget'],
  [/libwww-perl/i, 'libwww'],
  [/postman/i, 'postman'],
  [/insomnia/i, 'insomnia'],
];

export function headerBag(headers: { get(name: string): string | null }): Record<string, string> {
  const names = ['user-agent', 'accept', 'accept-language', 'sec-fetch-site', 'sec-fetch-mode',
    'sec-ch-ua', 'cookie', 'authorization', 'referer'];
  const out: Record<string, string> = {};
  for (const n of names) {
    const v = headers.get(n);
    if (v) out[n] = v;
  }
  return out;
}

/**
 * Veredicto com razoes explicitas. score = probabilidade de ser automatizado (0-100).
 * Comeca em 50 (nao sei); cada sinal move-o. Os limiares estao aqui, nao no middleware.
 */
export function classify(ua: string, headers: Record<string, string> = {}): Classification {
  const reasons: string[] = [];
  let score = 50;
  let family = 'browser';
  let declaredAi = false;
  let declaredSearch = false;

  for (const [re, fam] of AI_UAS) {
    if (re.test(ua)) { family = fam; declaredAi = true; score += 45; reasons.push('ua:' + fam); break; }
  }
  if (!declaredAi) {
    for (const [re, fam] of SEARCH_UAS) {
      if (re.test(ua)) { family = fam; declaredSearch = true; score += 35; reasons.push('ua:' + fam); break; }
    }
  }
  if (!declaredAi && !declaredSearch) {
    for (const [re, fam] of AUTOMATED_UAS) {
      if (re.test(ua)) { family = fam; score += 25; reasons.push('ua:' + fam); break; }
    }
  }
  if (!ua.trim()) { score += 20; reasons.push('ua-vazio'); }

  // Sinais que so um browser real manda.
  const browserSignals = ['sec-fetch-site', 'accept-language', 'sec-ch-ua'] as const;
  let seen = 0;
  for (const s of browserSignals) {
    if (headers[s]) seen += 1;
  }
  if (headers['accept']?.includes('text/html')) seen += 1;
  score -= seen * 14;
  if (seen > 0) reasons.push('sinais-browser:' + String(seen));
  if (!headers['accept-language']) { score += 6; reasons.push('sem-accept-language'); }
  if (headers['cookie']) { score -= 8; reasons.push('tem-cookie'); }

  score = Math.max(0, Math.min(100, score));
  // Quem se identifica (UA de crawler/agente/biblioteca) e bot, ponto: os cabecalhos
  // nao compram orcamento de humano. Os sinais de browser so movem o score.
  const declared = family !== 'browser';
  if (declared) score = Math.max(score, 60);
  const verdict: Verdict = declared || score >= 60 ? 'bot' : score <= 35 ? 'human' : 'unknown';
  return { verdict, score, family, reasons };
}

/**
 * Orcamento por veredicto (mesma janela de 60 s da ronda 06).
 * apiClient: biblioteca HTTP a pedir JSON — e o motor ou um integrador do cliente,
 * nao um scraper; leva o orcamento de um cliente, nao o de um bot.
 * internal: a rota /api/internal/* ja e autenticada por HMAC — o orcamento e da classe.
 */
export function budgetFor(verdict: Verdict, hostile = false, apiClient = false): RlClass {
  if (hostile) return { max: 6, windowSec: 60 };
  if (apiClient) return { max: 120, windowSec: 60 };
  if (verdict === 'human') return { max: 120, windowSec: 60 };
  if (verdict === 'unknown') return { max: 60, windowSec: 60 };
  return { max: 30, windowSec: 60 };
}

/** Integrador: UA de biblioteca HTTP a pedir JSON e nao HTML. */
export function isApiClient(classification: Classification, headers: Record<string, string>): boolean {
  if (classification.family === 'browser') return false;
  const accept = headers['accept'] ?? '';
  return accept.includes('json') && !accept.includes('text/html');
}

/** IPs marcados pelo honeypot: Map com TTL e teto (nada de crescer sem limite). */
const HOSTILE_TTL_MS = 60 * 60 * 1000;
const HOSTILE_MAX = 2000;
const hostile = new Map<string, number>();

export function markHostile(ip: string, now: number = Date.now()): void {
  if (hostile.size >= HOSTILE_MAX && !hostile.has(ip)) {
    const first = hostile.keys().next().value;
    if (first !== undefined) hostile.delete(first);
  }
  hostile.set(ip, now + HOSTILE_TTL_MS);
}

export function isHostile(ip: string, now: number = Date.now()): boolean {
  const until = hostile.get(ip);
  if (until === undefined) return false;
  if (until <= now) { hostile.delete(ip); return false; }
  return true;
}

export function hostileCount(): number { return hostile.size; }

export const TRAP_PATH = '/__trap';

export type GateInput = {
  pathname: string;
  method: string;
  ip: string;
  ua: string;
  headers: Record<string, string>;
};

export type GateDecision =
  | { action: 'trap' }
  | { action: 'deny'; status: number; reason: string }
  | { action: 'pass'; limit: RlClass; classification: Classification };

const PROTECTED_API = ['/api/assets', '/api/runs', '/api/findings', '/api/auth/session'];

/**
 * Decisao pura do middleware (testavel sem Next): honeypot, bot sem sessao em API
 * autenticada, e orcamento por veredicto. Nao incrementa contadores.
 */
export function gate(input: GateInput): GateDecision {
  if (input.pathname === TRAP_PATH) return { action: 'trap' };

  const classification = classify(input.ua, input.headers);
  const hostile = isHostile(input.ip);

  if (classification.verdict === 'bot' && !hostile) {
    const needsSession = PROTECTED_API.some((p) => input.pathname === p || input.pathname.startsWith(p + '/'));
    // Sessao nao e so cookie: quem se autentica com chave de API (`Authorization:
    // Bearer pf_...`) e um cliente sem cookie por definicao. Sem esta linha a
    // integracao por chave e barrada como "bot sem sessao" nas rotas de dados.
    // Cookie qualquer nao atravessa o gate: exige `__Host-sess` preenchido.
    const hasSessionCookie = /(?:^|;\s*)__Host-sess=[^\s;]+/.test(input.headers['cookie'] ?? '');
    const hasSession = hasSessionCookie
      || /^Bearer\s+\S+/i.test(input.headers['authorization'] ?? '');
    if (needsSession && !hasSession) {
      return { action: 'deny', status: 401, reason: 'bot-sem-sessao' };
    }
  }

  if (input.pathname.startsWith('/api/internal/') || input.pathname.startsWith('/api/webhooks/')) {
    return { action: 'pass', limit: { max: Number.MAX_SAFE_INTEGER, windowSec: 60 }, classification };
  }
  const limit = budgetFor(classification.verdict, hostile, isApiClient(classification, input.headers));
  return { action: 'pass', limit, classification };
}
