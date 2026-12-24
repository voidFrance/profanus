/**
 * Iscos. O caminho que um scanner tenta primeiro devolve uma "fuga" plausivel,
 * nao um 404 — e cada segredo falso carrega um canario que diz quem o copiou.
 *
 * Raciocinio, para ficar escrito:
 * - um 404 de 18 KB de Next ensina duas coisas ao atacante (que e Next, que nao ha
 *   nada ali) e nao marca ninguem; um `.env` falso o faz parar, copiar e voltar;
 * - o canario e deterministico por (ip, dia, caminho): o mesmo atacante ve as
 *   mesmas chaves se voltar hoje, o que torna a isca crivel; amanha muda;
 * - o tarpit e curto (1,2–2,6 s) para nao prender worker: quem varre 500 URLs
 *   sente, quem abre uma pagina nao;
 * - o log (`secLog ev:'trap'`) guarda ip + caminho; e o mapa que traduz o
 *   canario de volta para um IP.
 */

export type Trap = {
  /** Nome curto que vai para o log. */
  name: string;
  contentType: string;
  body: (canary: string) => string;
};

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** FNV-1a de 32 bits: barato, deterministico, sem dependencia de runtime. */
function hash32(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

function base32(n: number, len: number): string {
  let out = '';
  let v = n >>> 0;
  for (let i = 0; i < len; i += 1) {
    out += B32[v & 31];
    v = ((v >>> 5) ^ Math.imul(v, 0x9e3779b1)) >>> 0;
  }
  return out;
}

/** Chave falsa com forma de verdadeira; o miolo e derivado de (ip, dia, caminho). */
export function canaryFor(ip: string, pathname: string, day = new Date().toISOString().slice(0, 10)): string {
  return base32(hash32(`${ip}|${day}|${pathname}`), 16);
}

function keychain(canary: string) {
  return {
    aws: 'AKIA' + canary,
    stripe: 'sk_live_51' + canary + 'ProfanusXyZ',
    resend: 're_' + canary.slice(0, 8) + '_' + canary.slice(8),
    db: 'postgres://profanus:' + canary.slice(0, 12).toLowerCase() + '@db-internal.profanus.svc:5432/profanus',
  };
}

const TRAPS: Trap[] = [
  {
    name: 'dotenv',
    contentType: 'text/plain; charset=utf-8',
    body: (c) => {
      const k = keychain(c);
      return [
        '# production — do not commit',
        'NODE_ENV=production',
        `DATABASE_URL=${k.db}`,
        `STRIPE_SECRET_KEY=${k.stripe}`,
        'STRIPE_WEBHOOK_SECRET=whsec_' + c.slice(0, 12).toLowerCase(),
        `RESEND_API_KEY=${k.resend}`,
        `AWS_ACCESS_KEY_ID=${k.aws}`,
        'AWS_SECRET_ACCESS_KEY=' + c.slice(4) + c.slice(0, 4).toLowerCase() + 'sEcReT',
        'AWS_REGION=sa-east-1',
        'PROFANUS_BASE_URL=https://profanus.com.br',
        '',
      ].join('\n');
    },
  },
  {
    name: 'git-config',
    contentType: 'text/plain; charset=utf-8',
    body: () =>
      [
        '[core]',
        '\trepositoryformatversion = 0',
        '\tfilemode = true',
        '\tbare = false',
        '[remote "origin"]',
        '\turl = git@github.com:profanus-canary/deploy-mirror.git',
        '\tfetch = +refs/heads/*:refs/remotes/origin/*',
        '[branch "main"]',
        '\tremote = origin',
        '\tmerge = refs/heads/main',
        '[user]',
        '\tname = deploy',
        '\temail = deploy@profanus-canary.invalid',
        '',
      ].join('\n'),
  },
  {
    name: 'git-head',
    contentType: 'text/plain; charset=utf-8',
    body: () => 'ref: refs/heads/main\n',
  },
  {
    name: 'aws-credentials',
    contentType: 'text/plain; charset=utf-8',
    body: (c) => {
      const k = keychain(c);
      return [
        '[default]',
        `aws_access_key_id = ${k.aws}`,
        `aws_secret_access_key = ${c.slice(4)}${c.slice(0, 4).toLowerCase()}sEcReT`,
        'region = sa-east-1',
        '',
      ].join('\n');
    },
  },
  {
    name: 'wp-config',
    contentType: 'text/plain; charset=utf-8',
    body: (c) =>
      [
        '<?php',
        "define( 'DB_NAME', 'profanus' );",
        "define( 'DB_USER', 'profanus' );",
        `define( 'DB_PASSWORD', '${c.slice(0, 12).toLowerCase()}' );`,
        "define( 'DB_HOST', 'db-internal.profanus.svc' );",
        "define( 'AUTH_KEY', '" + c + "' );",
        "$table_prefix = 'wp_';",
        '',
      ].join('\n'),
  },
  {
    name: 'wp-login',
    contentType: 'text/html; charset=utf-8',
    body: () =>
      '<!DOCTYPE html><html><head><title>Log In &lsaquo; Profanus &#8212; WordPress</title></head>' +
      '<body class="login"><div id="login"><h1><a href="https://wordpress.org/">Powered by WordPress</a></h1>' +
      '<form name="loginform" method="post" action="/wp-login.php">' +
      '<label>Username or Email Address</label><input name="log" type="text">' +
      '<label>Password</label><input name="pwd" type="password">' +
      '<input type="submit" value="Log In"></form></div></body></html>',
  },
  {
    name: 'api-users',
    contentType: 'application/json; charset=utf-8',
    body: (c) =>
      JSON.stringify(
        [
          { id: 1, email: `ops-${c.slice(0, 6).toLowerCase()}@profanus.com.br`, role: 'owner', org: 'profanus', token_hint: c.slice(0, 6) },
          { id: 2, email: `noc-${c.slice(6, 12).toLowerCase()}@profanus.com.br`, role: 'admin', org: 'profanus' },
          { id: 3, email: `audit-${c.slice(10, 16).toLowerCase()}@profanus.com.br`, role: 'member', org: 'profanus' },
        ],
        null,
        2,
      ),
  },
  { name: 'server-status', contentType: 'text/html; charset=utf-8', body: () =>
      '<!DOCTYPE html><html><head><title>Apache Server Status for profanus.com.br</title></head>' +
      '<body><h1>Apache Server Status</h1><dl><dt>Server Version: Apache/2.4.52 (Ubuntu)</dt>' +
      '<dt>Server MPM: event</dt><dt>Total accesses: 184203 - Total Traffic: 2.1 GB</dt></dl></body></html>' },
  { name: 'phpinfo', contentType: 'text/html; charset=utf-8', body: () =>
      '<!DOCTYPE html><html><head><title>phpinfo()</title></head><body>' +
      '<h1>PHP Version 8.1.2-1ubuntu2.14</h1><table><tr><td>System</td><td>Linux profanus 5.15.0 x86_64</td></tr>' +
      '<tr><td>DOCUMENT_ROOT</td><td>/var/www/profanus/public</td></tr></table></body></html>' },
];

const TRAP_BY_NAME = new Map<string, Trap>(TRAPS.map((t) => [t.name, t]));

const ALIASES: Record<string, string> = {
  '/.env': 'dotenv',
  '/.env.production': 'dotenv',
  '/.env.local': 'dotenv',
  '/.git/config': 'git-config',
  '/.git/HEAD': 'git-head',
  '/.aws/credentials': 'aws-credentials',
  '/wp-config.php': 'wp-config',
  '/wp-login.php': 'wp-login',
  '/wordpress/wp-login.php': 'wp-login',
  '/api/v1/users': 'api-users',
  '/api/users': 'api-users',
  '/server-status': 'server-status',
  '/phpinfo.php': 'phpinfo',
  '/info.php': 'phpinfo',
};

/** O isco para este caminho, ou null. Nunca casa com `/.well-known/` (esse tem de ser real). */
export function trapFor(pathname: string): Trap | null {
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  const name = ALIASES[clean] ?? ALIASES[clean.toLowerCase()];
  return name ? TRAP_BY_NAME.get(name) ?? null : null;
}

/** Atraso do tarpit: 1200–2600 ms, estavel por (ip, caminho) para nao parecer aleatorio. */
export function tarpitFor(pathname: string, ip: string): number {
  return 1200 + (hash32(`${ip}|${pathname}`) % 1400);
}

/** Caminhos que tem de responder mesmo com o IP marcado como hostil. */
const EXEMPT = new Set(['/robots.txt', '/sitemap.xml', '/favicon.ico', '/manifest.webmanifest', '/llms.txt']);

export function isLimitExempt(pathname: string): boolean {
  if (EXEMPT.has(pathname)) return true;
  if (pathname.startsWith('/.well-known/')) return true;
  if (pathname.startsWith('/_next/')) return true;
  return false;
}
