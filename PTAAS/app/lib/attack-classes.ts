/**
 * Catálogo único das 28 classes de ataque reconhecidas pelo motor
 * (`PTAAS/engine/profanus/scope.py` -> `KNOWN_CLASSES`).
 *
 * Semântica do `scope.json v1`:
 *   - Verbos HTTP ficam em maiúsculas em `methods` (GET, HEAD, POST, ...).
 *   - Classes permitidas ficam em minúsculas em `methods`.
 *   - Classes bloqueadas ficam em minúsculas em `exclusions`.
 *   - Caminhos/URLs excluídos ficam em `exclusions` (ex.: `/admin`, `/checkout`).
 */

export type AttackCategory =
  | 'surface'
  | 'injection'
  | 'auth'
  | 'api_logic';

export type AttackImpact = 'passive' | 'active' | 'intrusive';

export interface AttackClassDef {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly category: AttackCategory;
  readonly impact: AttackImpact;
}

export const HTTP_METHODS = [
  'GET',
  'HEAD',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'OPTIONS',
] as const;

export type HttpMethod = (typeof HTTP_METHODS)[number];

export const HTTP_METHOD_SET = new Set<string>(HTTP_METHODS);

export const ATTACK_CATEGORIES: readonly {
  readonly id: AttackCategory;
  readonly label: string;
  readonly hint: string;
}[] = [
  {
    id: 'surface',
    label: 'Configuração e superfície',
    hint: 'Cabeçalhos, TLS/CORS, cookies, redirecionamento e bypass de proteção.',
  },
  {
    id: 'injection',
    label: 'Injeção',
    hint: 'XSS, SQLi, SSTI, LFI, CRLF, SSRF, XXE, CMDi e NoSQLi.',
  },
  {
    id: 'auth',
    label: 'Autenticação, sessão e acesso',
    hint: 'IDOR, BFLA, JWT, CSRF, reset de senha, rate limit e enumeração.',
  },
  {
    id: 'api_logic',
    label: 'API, upload e lógica',
    hint: 'Upload, GraphQL, mass assignment, race condition e regras de negócio.',
  },
];

export const ATTACK_CLASSES: readonly AttackClassDef[] = [
  // Configuração e superfície
  {
    id: 'headers',
    label: 'Headers de segurança',
    description: 'HSTS, CSP, X-Frame-Options, Referrer-Policy e vazamento de versão.',
    category: 'surface',
    impact: 'passive',
  },
  {
    id: 'cors',
    label: 'CORS',
    description: 'Reflexão de Origin, curinga com credenciais e permissões amplas.',
    category: 'surface',
    impact: 'passive',
  },
  {
    id: 'cookies',
    label: 'Cookies',
    description: 'Ausência de Secure, HttpOnly e SameSite em cookies de sessão.',
    category: 'surface',
    impact: 'passive',
  },
  {
    id: 'reflect',
    label: 'Reflexão de entrada',
    description: 'Parâmetros refletidos na resposta sem sanitização adequada.',
    category: 'surface',
    impact: 'active',
  },
  {
    id: 'redirect',
    label: 'Open Redirect',
    description: 'Redirecionamento aberto para domínios externos via parâmetro.',
    category: 'surface',
    impact: 'active',
  },
  {
    id: 'bypass403',
    label: 'Bypass de 403',
    description: 'Testes de contorno de bloqueio de rota por cabeçalhos e caminho.',
    category: 'surface',
    impact: 'active',
  },

  // Injeção
  {
    id: 'xss',
    label: 'XSS',
    description: 'Cross-site scripting refletido em parâmetros e endpoints.',
    category: 'injection',
    impact: 'active',
  },
  {
    id: 'domxss',
    label: 'DOM XSS',
    description: 'Execução de script no navegador via fontes/sinks do DOM.',
    category: 'injection',
    impact: 'active',
  },
  {
    id: 'sqli',
    label: 'SQL Injection',
    description: 'Sondas de injeção SQL baseadas em erro, booleano ou tempo.',
    category: 'injection',
    impact: 'intrusive',
  },
  {
    id: 'nosqli',
    label: 'NoSQL Injection',
    description: 'Injeção de operadores em consultas MongoDB/NoSQL.',
    category: 'injection',
    impact: 'intrusive',
  },
  {
    id: 'ssti',
    label: 'SSTI',
    description: 'Injeção em template server-side com avaliação de expressões.',
    category: 'injection',
    impact: 'intrusive',
  },
  {
    id: 'lfi',
    label: 'LFI / Path Traversal',
    description: 'Leitura ou inclusão indevida de arquivos locais via caminho.',
    category: 'injection',
    impact: 'intrusive',
  },
  {
    id: 'crlf',
    label: 'CRLF Injection',
    description: 'Injeção de quebra de linha em cabeçalhos HTTP.',
    category: 'injection',
    impact: 'active',
  },
  {
    id: 'ssrf',
    label: 'SSRF',
    description: 'Requisições forjadas do servidor para alvos internos ou externos.',
    category: 'injection',
    impact: 'intrusive',
  },
  {
    id: 'xxe',
    label: 'XXE',
    description: 'Entidades externas em parsers XML.',
    category: 'injection',
    impact: 'intrusive',
  },
  {
    id: 'cmdi',
    label: 'Command Injection',
    description: 'Injeção de comandos de sistema operacional.',
    category: 'injection',
    impact: 'intrusive',
  },

  // Autenticação, sessão e acesso
  {
    id: 'idor',
    label: 'IDOR',
    description: 'Acesso indevido a recursos de outro usuário/organização por ID.',
    category: 'auth',
    impact: 'active',
  },
  {
    id: 'bfla',
    label: 'BFLA',
    description: 'Acesso a funções/rotas administrativas sem permissão adequada.',
    category: 'auth',
    impact: 'active',
  },
  {
    id: 'jwt',
    label: 'JWT',
    description: 'Falhas de assinatura, algoritmo, expiração ou claims em tokens JWT.',
    category: 'auth',
    impact: 'active',
  },
  {
    id: 'csrf',
    label: 'CSRF',
    description: 'Ausência de proteção contra requisições forjadas entre origens.',
    category: 'auth',
    impact: 'active',
  },
  {
    id: 'reset',
    label: 'Reset de senha',
    description: 'Falhas no fluxo de recuperação de senha e tokens de reset.',
    category: 'auth',
    impact: 'intrusive',
  },
  {
    id: 'ratelimit',
    label: 'Rate limiting',
    description: 'Verificação de limite de requisições em rotas sensíveis.',
    category: 'auth',
    impact: 'intrusive',
  },
  {
    id: 'enum',
    label: 'Enumeração',
    description: 'Descoberta de usuários, contas ou recursos por resposta/timing.',
    category: 'auth',
    impact: 'active',
  },

  // API, upload e lógica
  {
    id: 'upload',
    label: 'Upload de arquivos',
    description: 'Validação de extensão, tipo MIME e risco de execução em uploads.',
    category: 'api_logic',
    impact: 'intrusive',
  },
  {
    id: 'graphql',
    label: 'GraphQL',
    description: 'Introspecção, autorização em campos/mutações e queries abusivas.',
    category: 'api_logic',
    impact: 'active',
  },
  {
    id: 'massassign',
    label: 'Mass Assignment',
    description: 'Injeção de campos extras não esperados em payloads JSON/form.',
    category: 'api_logic',
    impact: 'intrusive',
  },
  {
    id: 'race',
    label: 'Race Condition',
    description: 'Requisições concorrentes para testar condições de corrida/TOCTOU.',
    category: 'api_logic',
    impact: 'intrusive',
  },
  {
    id: 'logic',
    label: 'Lógica de negócio',
    description: 'Checagens de fluxo, limites e consistência de estado.',
    category: 'api_logic',
    impact: 'intrusive',
  },
];

export const KNOWN_ATTACK_CLASS_SET = new Set<string>(
  ATTACK_CLASSES.map((item) => item.id),
);

export const ALL_ATTACK_CLASS_IDS: readonly string[] = ATTACK_CLASSES.map(
  (item) => item.id,
);

export const PASSIVE_ATTACK_CLASS_IDS: readonly string[] = ATTACK_CLASSES.filter(
  (item) => item.impact === 'passive',
).map((item) => item.id);

export const NON_INTRUSIVE_ATTACK_CLASS_IDS: readonly string[] =
  ATTACK_CLASSES.filter((item) => item.impact !== 'intrusive').map(
    (item) => item.id,
  );

export function isHttpMethodToken(value: string): boolean {
  return HTTP_METHOD_SET.has(value.trim().toUpperCase());
}

export function isAttackClassToken(value: string): boolean {
  return KNOWN_ATTACK_CLASS_SET.has(value.trim().toLowerCase());
}

/** Normaliza token de `methods`: verbo HTTP em MAIÚSCULAS ou classe em minúsculas. */
export function normalizeMethodOrClass(raw: string): string {
  const trimmed = raw.trim();
  const upper = trimmed.toUpperCase();
  if (HTTP_METHOD_SET.has(upper)) return upper;
  return trimmed.toLowerCase();
}

/** Separa `methods` e `exclusions` gravados para exibição estruturada na UI. */
export function splitAuthorizationScope(
  methods: readonly string[],
  exclusions: readonly string[],
): {
  httpMethods: string[];
  allowedClasses: string[];
  excludedClasses: string[];
  pathExclusions: string[];
} {
  const httpMethods: string[] = [];
  const allowedClasses: string[] = [];
  const excludedClasses: string[] = [];
  const pathExclusions: string[] = [];

  for (const raw of methods) {
    const token = raw.trim();
    if (!token) continue;
    const upper = token.toUpperCase();
    const lower = token.toLowerCase();
    if (HTTP_METHOD_SET.has(upper)) {
      if (!httpMethods.includes(upper)) httpMethods.push(upper);
    } else if (KNOWN_ATTACK_CLASS_SET.has(lower)) {
      if (!allowedClasses.includes(lower)) allowedClasses.push(lower);
    }
  }

  for (const raw of exclusions) {
    const token = raw.trim();
    if (!token) continue;
    const lower = token.toLowerCase();
    if (
      !lower.startsWith('/') &&
      !lower.startsWith('http://') &&
      !lower.startsWith('https://') &&
      KNOWN_ATTACK_CLASS_SET.has(lower)
    ) {
      if (!excludedClasses.includes(lower)) excludedClasses.push(lower);
    } else if (!pathExclusions.includes(token)) {
      pathExclusions.push(token);
    }
  }

  return {
    httpMethods,
    allowedClasses,
    excludedClasses,
    pathExclusions,
  };
}
