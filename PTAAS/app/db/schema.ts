import { sql } from 'drizzle-orm';
import {
  bigserial,
  boolean,
  check,
  customType,
  index,
  inet,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

const citext = customType<{ data: string; driverData: string }>({
  dataType() {
    return 'citext';
  },
});

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return 'bytea';
  },
});

export const orgs = pgTable('orgs', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  /** Tokens do portal (/p/<token>) emitidos até este instante deixam de abrir (0011). */
  portalRevokedBefore: timestamp('portal_revoked_before', { withTimezone: true }),
});

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => orgs.id, { onDelete: 'cascade' }),
  email: citext('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  role: text('role').notNull().default('owner'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Cadastro pendente de confirmação de e-mail (0018). Global por desenho: ainda
 * não existe org. A conta real só nasce em finalizePendingRegistration().
 */
export const pendingRegistrations = pgTable(
  'pending_registrations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    email: citext('email').notNull(),
    orgName: text('org_name').notNull(),
    acceptedTerms: text('accepted_terms').notNull(),
    acceptedPrivacy: text('accepted_privacy').notNull(),
    tokenHash: bytea('token_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    requestedIp: text('requested_ip'),
    userAgent: text('user_agent'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('pending_registrations_token').on(table.tokenHash),
    index('pending_registrations_expiry').on(table.expiresAt),
  ],
);

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: bytea('token_hash').notNull().unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    lastSeen: timestamp('last_seen', { withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    absoluteExpiresAt: timestamp('absolute_expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    ip: text('ip'),
    ua: text('ua'),
  },
  (table) => [index('sessions_user_id_idx').on(table.userId)],
);

export const assets = pgTable(
  'assets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    value: text('value').notNull(),
    verifyToken: text('verify_token').notNull(),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    /** dns_txt | well_known | meta | signed_email (0005). */
    verifiedChannel: text('verified_channel'),
    /** O que o DNS/HTTP devolveu, tal e qual, no momento da prova. */
    verifiedEvidence: jsonb('verified_evidence').$type<Record<string, unknown>>(),
    /** IP do alvo na prova; F3 compara com o resolvido no disparo. */
    verifiedIp: inet('verified_ip'),
    /** Validade da prova (TTL 7 dias). Null = não comprovada para o portão. */
    verificationExpiresAt: timestamp('verification_expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('assets_org_id_idx').on(table.orgId),
    check(
      'assets_verified_channel_check',
      sql`${table.verifiedChannel} is null or ${table.verifiedChannel} in ('dns_txt', 'well_known', 'meta', 'signed_email')`,
    ),
    check(
      'assets_verification_channel_required',
      sql`${table.verificationExpiresAt} is null or ${table.verifiedChannel} is not null`,
    ),
  ],
);

/** Carta de autorização por ativo (0005). Revoga-se, nunca se apaga. */
export const authorizations = pgTable(
  'authorizations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    assetId: uuid('asset_id')
      .notNull()
      .references(() => assets.id, { onDelete: 'cascade' }),
    signedByName: text('signed_by_name').notNull(),
    signedByRole: text('signed_by_role').notNull(),
    /** NULL na autorização declarada pelo console (0009): o CPF/CNPJ não é pedido. */
    signedByDoc: text('signed_by_doc'),
    signedByEmail: citext('signed_by_email').notNull(),
    pdfSha256: text('pdf_sha256').notNull(),
    windowFrom: timestamp('window_from', { withTimezone: true }).notNull(),
    windowTo: timestamp('window_to', { withTimezone: true }).notNull(),
    maxRps: integer('max_rps').notNull().default(5),
    methods: text('methods').array().default([]).notNull(),
    exclusions: text('exclusions').array().default([]).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    /** NULL = autorização anterior a 0009 (self-service); ver consentGrandfathered. */
    termsVersion: text('terms_version'),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    acceptedIp: inet('accepted_ip'),
    acceptedIpSource: text('accepted_ip_source').notNull().default('missing'),
    acceptedUa: text('accepted_ua'),
    declaredPowers: boolean('declared_powers').notNull().default(false),
    notifiedProvider: boolean('notified_provider').notNull().default(false),
    /** Versão da carta usada (0015); content/legal/letter-map.json mapeia termos -> carta. */
    letterVersion: text('letter_version'),
  },
  (table) => [
    index('authorizations_org_id_idx').on(table.orgId),
    check('authorizations_window_check', sql`${table.windowTo} > ${table.windowFrom}`),
    check('authorizations_max_rps_check', sql`${table.maxRps} > 0`),
    check(
      'authorizations_accepted_ip_source_check',
      sql`${table.acceptedIpSource} in ('missing', 'header', 'socket')`,
    ),
  ],
);

/** Versões publicadas dos Termos e da Privacidade; o texto está em content/legal/. */
export const termsVersions = pgTable(
  'terms_versions',
  {
    version: text('version').notNull(),
    kind: text('kind').notNull(),
    bodySha256: text('body_sha256').notNull(),
    publishedAt: timestamp('published_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [primaryKey({ columns: [table.version, table.kind] })],
);

/** Aceite de uma versão por um usuário. Só-acréscimo: o app não tem UPDATE nem DELETE. */
export const consents = pgTable(
  'consents',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    version: text('version').notNull(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }).defaultNow().notNull(),
    ip: inet('ip'),
    userAgent: text('user_agent'),
  },
  (table) => [
    uniqueIndex('consents_user_id_kind_version_key').on(table.userId, table.kind, table.version),
    index('consents_org_id_idx').on(table.orgId),
  ],
);

export const plans = pgTable('plans', {
  code: text('code').primaryKey(),
  name: text('name').notNull(),
  priceCents: integer('price_cents').notNull(),
  runsPerMonth: integer('runs_per_month').notNull(),
});

export const subscriptions = pgTable('subscriptions', {
  id: uuid('id').defaultRandom().primaryKey(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => orgs.id, { onDelete: 'cascade' }),
  planCode: text('plan_code')
    .notNull()
    .references(() => plans.code),
  status: text('status').notNull(),
  periodStart: timestamp('period_start', { withTimezone: true }).notNull(),
  periodEnd: timestamp('period_end', { withTimezone: true }).notNull(),
});

export const runs = pgTable('runs', {
  id: uuid('id').defaultRandom().primaryKey(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => orgs.id, { onDelete: 'cascade' }),
  assetId: uuid('asset_id')
    .notNull()
    .references(() => assets.id, { onDelete: 'cascade' }),
  state: text('state').notNull(),
  /** Perfil do motor (orçamento de unidades): quick | standard | deep. Define o custo em créditos. */
  profile: text('profile').notNull().default('standard'),
  /** Autorização vigente no disparo (0005). Null = portão desligado. */
  authorizationId: uuid('authorization_id').references(() => authorizations.id),
  /** sha256 do scope.json canônico — preenchido em F3. */
  scopeSha256: text('scope_sha256'),
  /** Bytes exatos do scope.json canônico cujo sha256 está em scope_sha256 (0012). */
  scopeCanonical: text('scope_canonical'),
  /** live | fixture (0012). fixture nunca reserva nem liquida créditos. */
  mode: text('mode').notNull().default('live'),
  /** Plano pedido pelo operador em /api/internal/run (0011); nulo nos runs de sessão. */
  plan: text('plan').references(() => plans.code),
  startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
  counters: jsonb('counters').$type<Record<string, number>>().default({}).notNull(),
}, (table) => [
  // Achado do Puma: valor inválido aqui vai ao motor e sai em run error (com
  // refund) — não perde crédito, mas polui a fila. O banco recusa na entrada.
  check('runs_profile_check', sql`${table.profile} in ('quick', 'standard', 'deep')`),
  check('runs_mode_check', sql`${table.mode} in ('live', 'fixture')`),
  check(
    'runs_state_check',
    sql`${table.state} in ('pending', 'running', 'done', 'error', 'cancelled')`,
  ),
]);

export const findings = pgTable(
  'findings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    runId: uuid('run_id')
      .notNull()
      .references(() => runs.id, { onDelete: 'cascade' }),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    severity: text('severity').notNull(),
    cwe: text('cwe').array().default([]).notNull(),
    cve: text('cve').array().default([]).notNull(),
    endpoint: text('endpoint').notNull(),
    confidence: text('confidence').notNull(),
    title: text('title').notNull(),
    evidencePath: text('evidence_path').notNull(),
    description: text('description'),
    impact: text('impact'),
    remediation: text('remediation'),
    detail: jsonb('detail').$type<Record<string, unknown>>().default({}).notNull(),
  },
  (table) => [index('findings_run_id_severity_idx').on(table.runId, table.severity)],
);

/**
 * Chaves de API por org. O token completo só existe em memória no momento da criação:
 * guarda-se o `prefix` (público, para lookup/diagnóstico) e o `key_hash` (sha256, em repouso).
 */
export const apiKeys = pgTable(
  'api_keys',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    prefix: text('prefix').notNull(),
    keyHash: bytea('key_hash').notNull().unique(),
    scopes: text('scopes').array().default(['read', 'write']).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    rotatedFrom: uuid('rotated_from'),
    replacedBy: uuid('replaced_by'),
  },
  (table) => [
    index('api_keys_org_id_idx').on(table.orgId),
    index('api_keys_prefix_idx').on(table.prefix),
  ],
);

/** Fases do motor (E0–E5) por run. `org_id` existe para RLS directa. */
export const phases = pgTable(
  'phases',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    runId: uuid('run_id')
      .notNull()
      .references(() => runs.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    ordinal: integer('ordinal').default(0).notNull(),
    state: text('state').default('pending').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    counters: jsonb('counters').$type<Record<string, number>>().default({}).notNull(),
  },
  (table) => [
    uniqueIndex('phases_run_id_name_idx').on(table.runId, table.name),
    index('phases_org_id_idx').on(table.orgId),
  ],
);

/** Evidência em disco (path + digest), ligada opcionalmente a um achado. */
export const evidence = pgTable(
  'evidence',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    runId: uuid('run_id')
      .notNull()
      .references(() => runs.id, { onDelete: 'cascade' }),
    findingId: uuid('finding_id').references(() => findings.id, { onDelete: 'cascade' }),
    path: text('path').notNull(),
    sha256: text('sha256').notNull(),
    mime: text('mime'),
    bytes: integer('bytes'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('evidence_run_id_idx').on(table.runId),
    index('evidence_org_id_idx').on(table.orgId),
  ],
);

/**
 * Chaves de idempotência por org + rota. A resposta é guardada para replay exacto.
 * `request_hash` detecta reutilização da mesma chave com corpo diferente.
 */
export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    route: text('route').notNull(),
    key: text('key').notNull(),
    requestHash: text('request_hash'),
    status: integer('status').notNull(),
    response: jsonb('response').$type<unknown>(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.orgId, table.route, table.key] }),
    index('idempotency_keys_expires_at_idx').on(table.expiresAt),
  ],
);

export const coverage = pgTable('coverage', {
  id: uuid('id').defaultRandom().primaryKey(),
  runId: uuid('run_id')
    .notNull()
    .references(() => runs.id, { onDelete: 'cascade' }),
  stage: text('stage').notNull(),
  tested: integer('tested').notNull().default(0),
  skipped: integer('skipped').notNull().default(0),
  note: text('note'),
});

export const auditLog = pgTable('audit_log', {
  id: bigserial('id', { mode: 'bigint' }).primaryKey(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => orgs.id, { onDelete: 'cascade' }),
  actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
  action: text('action').notNull(),
  payload: jsonb('payload').$type<Record<string, unknown>>().default({}).notNull(),
  prevHash: bytea('prev_hash').notNull(),
  hash: bytea('hash').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const rateLimits = pgTable(
  'rate_limits',
  {
    key: text('key').notNull(),
    ts: timestamp('ts', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('rate_limits_key_ts_idx').on(table.key, table.ts)],
);

/* ---------------------------------------------------------------- créditos */
/* Pivot de produto aprovado pelo dono (29/11/2026): o sistema funciona por    */
/* créditos. Débito na reserva (POST /api/runs), fechamento único na função    */
/* SQL `credit_close_run` (db/migrations/0004_credits.sql) — chamada pelo      */
/* callback do worker e pela recuperação de runs órfãos.                       */

/** Carteira por org: 1 linha, saldo inteiro que nunca fica negativo. */
export const creditWallets = pgTable('credit_wallets', {
  orgId: uuid('org_id')
    .primaryKey()
    .references(() => orgs.id, { onDelete: 'cascade' }),
  balance: integer('balance').notNull().default(0),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

/** Ledger append-only. `balance_after` permite reconciliar qualquer estado passado. */
export const creditTransactions = pgTable(
  'credit_transactions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    /** purchase | bonus | reservation | settlement | refund | adjustment */
    kind: text('kind').notNull(),
    delta: integer('delta').notNull(),
    balanceAfter: integer('balance_after').notNull(),
    /** run_id, id do pagamento no gateway ou motivo do ajuste. */
    reference: text('reference'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    /** Idempotency-Key do ajuste administrativo (0017); única por org quando presente. */
    idempotencyKey: text('idempotency_key'),
  },
  (table) => [
    index('credit_tx_org_created_idx').on(table.orgId, table.createdAt),
    uniqueIndex('credit_tx_org_idempotency_key_idx')
      .on(table.orgId, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} is not null`),
  ],
);

/**
 * Débito em aberto por run. UNIQUE(run_id) é a idempotência estrutural: um run
 * debita no máximo uma vez, seja em retry do POST, seja em corrida de callbacks.
 */
export const creditReservations = pgTable(
  'credit_reservations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    runId: uuid('run_id')
      .notNull()
      .references(() => runs.id, { onDelete: 'cascade' }),
    amount: integer('amount').notNull(),
    /** reserved | settled | refunded */
    state: text('state').notNull().default('reserved'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    settledAt: timestamp('settled_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('credit_reservations_run_id_idx').on(table.runId),
    index('credit_reservations_org_state_idx').on(table.orgId, table.state),
  ],
);

/** Pacote de créditos à venda. Global por desenho (como `plans`). */
export const creditPackages = pgTable('credit_packages', {
  code: text('code').primaryKey(),
  name: text('name').notNull(),
  priceCents: integer('price_cents').notNull(),
  credits: integer('credits').notNull(),
  bonusCredits: integer('bonus_credits').notNull().default(0),
  active: boolean('active').notNull().default(true),
  sort: integer('sort').notNull().default(0),
  /** plan = plano mensal; pack = pacote avulso de créditos. */
  kind: text('kind').notNull().default('pack'),
});

/**
 * Custo em créditos por ação — config viva: muda sem deploy.
 * Chaves: run.quick | run.standard | run.deep | stage.browser | stage.llm.
 */
export const creditCosts = pgTable('credit_costs', {
  key: text('key').primaryKey(),
  credits: integer('credits').notNull(),
  note: text('note'),
});

/**
 * Pagamento de pacote no gateway. UNIQUE(gateway, gateway_payment_id) torna o
 * webhook idempotente: reentrega credita uma vez só.
 */
export const creditPayments = pgTable(
  'credit_payments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    /** mercadopago | stripe */
    gateway: text('gateway').notNull(),
    gatewayPaymentId: text('gateway_payment_id').notNull(),
    packageCode: text('package_code').references(() => creditPackages.code),
    amountCents: integer('amount_cents').notNull(),
    creditsGranted: integer('credits_granted').notNull(),
    /** pending | approved | failed | refunded */
    status: text('status').notNull().default('pending'),
    raw: jsonb('raw').$type<Record<string, unknown>>().default({}).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('credit_payments_gateway_id_idx').on(table.gateway, table.gatewayPaymentId),
    index('credit_payments_org_created_idx').on(table.orgId, table.createdAt),
  ],
);

/** Relatório selado, um por run (0011). Imutável: o banco recusa UPDATE. */
export const reports = pgTable(
  'reports',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    runId: uuid('run_id')
      .notNull()
      .references(() => runs.id, { onDelete: 'cascade' }),
    sha256: text('sha256').notNull(),
    markdown: text('markdown').notNull(),
    bytes: integer('bytes').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('reports_run_id_idx').on(table.runId),
    index('reports_org_id_created_at_idx').on(table.orgId, table.createdAt.desc()),
    check('reports_sha256_check', sql`${table.sha256} ~ '^[0-9a-f]{64}$'`),
  ],
);

/** Uma linha por tentativa de envio do relatório (0011). `failed` não é erro da entrega. */
export const deliveries = pgTable(
  'deliveries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    runId: uuid('run_id')
      .notNull()
      .references(() => runs.id, { onDelete: 'cascade' }),
    reportId: uuid('report_id').references(() => reports.id, { onDelete: 'set null' }),
    email: text('email').notNull(),
    sentAt: timestamp('sent_at', { withTimezone: true }).defaultNow().notNull(),
    /** sent | failed */
    state: text('state').$type<'sent' | 'failed'>().notNull(),
    error: text('error'),
    providerId: text('provider_id'),
  },
  (table) => [
    index('deliveries_run_id_sent_at_idx').on(table.runId, table.sentAt.desc()),
    index('deliveries_org_id_sent_at_idx').on(table.orgId, table.sentAt.desc()),
    check('deliveries_state_check', sql`${table.state} in ('sent', 'failed')`),
  ],
);

/** Nonces do HMAC interno (0013). Global, sem RLS: o callback chega sem org. */
export const hmacNonces = pgTable(
  'hmac_nonces',
  {
    nonce: text('nonce').primaryKey(),
    route: text('route').notNull(),
    bodySha256: text('body_sha256').notNull(),
    status: integer('status'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('hmac_nonces_created_at_idx').on(table.createdAt)],
);

/** Pedido de run do cliente; o operador decide e cria o run (0014). */
export const runRequests = pgTable(
  'run_requests',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    assetId: uuid('asset_id')
      .notNull()
      .references(() => assets.id, { onDelete: 'cascade' }),
    /** scan | retest */
    kind: text('kind').notNull(),
    retestOf: uuid('retest_of').references(() => runs.id),
    /** quick | standard | deep */
    profile: text('profile').notNull(),
    note: text('note'),
    /** requested | accepted | rejected | fulfilled | cancelled */
    state: text('state').notNull().default('requested'),
    requestedBy: uuid('requested_by').references(() => users.id),
    decidedBy: text('decided_by'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    decisionReason: text('decision_reason'),
    runId: uuid('run_id')
      .unique()
      .references(() => runs.id),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('run_requests_org_id_created_at_idx').on(table.orgId, table.createdAt.desc()),
    uniqueIndex('run_requests_open_asset_idx')
      .on(table.assetId)
      .where(sql`${table.state} in ('requested', 'accepted')`),
    check('run_requests_kind_check', sql`${table.kind} in ('scan', 'retest')`),
    check('run_requests_profile_check', sql`${table.profile} in ('quick', 'standard', 'deep')`),
    check(
      'run_requests_state_check',
      sql`${table.state} in ('requested', 'accepted', 'rejected', 'fulfilled', 'cancelled')`,
    ),
    check('run_requests_note_check', sql`${table.note} is null or length(${table.note}) <= 2000`),
  ],
);
