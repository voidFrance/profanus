// CWE-117-safe security log: uma linha JSON por evento, campos saneados e contados.
// Sem isto, a app nao tem memoria nenhuma de quem a atacou (OWASP A09:2025).
export type SecEvent = {
  ev:
    | 'rate_limit'
    | 'bot_deny'
    | 'trap'
    | 'bad_host'
    | 'uri_too_long'
    | 'misdirected_host'
    | 'csrf_reject';
  ip?: string;
  route?: string;
  status?: number;
  tier?: string;
  reason?: string;
};

const MAX_FIELD = 200;
const CTRL = /[\u0000-\u001f\u007f]/g;

/** Tira caracteres de controlo (CR/LF/TAB/ESC) e corta o tamanho: sem CRLF, sem log forjado. */
export function sanitize(value: unknown, max = MAX_FIELD): string {
  if (value === null || value === undefined) return '';
  return String(value).replace(CTRL, ' ').slice(0, max);
}

/**
 * Rotas cujo segmento seguinte é uma credencial (link mágico): `/p/<token>` (portal) e
 * `/i/<token>` (intake). O token nunca chega ao log; fica só o prefixo da rota.
 */
const CREDENTIAL_ROUTE = /^(\/(?:p|i))\/[^/?#]+/;

export function redactRoute(route: string): string {
  return route.replace(CREDENTIAL_ROUTE, '$1/[redacted]').replace(/[?#].*$/, '');
}

const counters = new Map<string, number>();

export function secLog(event: SecEvent): void {
  const rec: Record<string, string | number> = { t: new Date().toISOString(), ev: sanitize(event.ev, 32) };
  if (event.ip !== undefined) rec['ip'] = sanitize(event.ip, 64);
  if (event.route !== undefined) rec['route'] = sanitize(redactRoute(String(event.route)), 120);
  if (event.status !== undefined) rec['status'] = event.status;
  if (event.tier !== undefined) rec['tier'] = sanitize(event.tier, 32);
  if (event.reason !== undefined) rec['reason'] = sanitize(event.reason, 80);
  const key = rec['ev'] + ':' + (rec['status'] ?? '');
  counters.set(key, (counters.get(key) ?? 0) + 1);
  // console (e nao process.stderr) porque o middleware corre no Edge Runtime.
  console.warn('[sec] ' + JSON.stringify(rec));
}

export function countersSnapshot(): Record<string, number> {
  return Object.fromEntries(counters);
}

export function resetSecCounters(): void {
  counters.clear();
}
