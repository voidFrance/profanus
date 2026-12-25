// Corre: DATABASE_URL=postgres://rls:rls@127.0.0.1:5433/profanus node --test tests/password-reset.test.ts
//
// O Resend é stubado: o teste intercepta o POST para api.resend.com e guarda o
// corpo, que é como se lê o link — o token em claro só existe lá (no banco fica
// o sha256). Sem DATABASE_URL os testes fazem skip honesto.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { register } from 'node:module';
import test from 'node:test';

// resolve '@/lib/x' e o sufixo .ts, como os outros testes da app fazem.
register(new URL('./esm-alias-loader.mjs', import.meta.url));

const HAS_DB = !!process.env.DATABASE_URL;

interface Enviado {
  to: string[];
  subject: string;
  text: string;
}

let ultimo: Enviado | null = null;
const fetchReal = globalThis.fetch;
globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
  if (String(url).includes('api.resend.com')) {
    ultimo = JSON.parse(String(init?.body ?? '{}')) as Enviado;
    return new Response(JSON.stringify({ id: 'stub' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }
  return fetchReal(url, init);
}) as typeof fetch;

process.env.RESEND_API_KEY = 're_de_teste';
process.env.PROFANUS_BASE_URL = 'https://profanus.test';

const { POST: pedir } = await import('../app/api/auth/password-reset/route.ts');
const { POST: confirmar } = await import('../app/api/auth/password-reset/confirm/route.ts');

/** Pedido com Origin same-origin (o CSRF da rota é por Origin) e IP controlável. */
function req(body: unknown, ip?: string): Request {
  return new Request('https://profanus.test/api/auth/password-reset', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: 'https://profanus.test',
      'x-real-ip': ip ?? `198.51.100.${Math.floor(Math.random() * 200)}`,
    },
    body: JSON.stringify(body),
  });
}

/** Sem Origin e sem cookie: o duplo envio também não tem token. */
function reqSemCsrf(body: unknown): Request {
  return new Request('https://profanus.test/api/auth/password-reset', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-real-ip': '198.51.100.199' },
    body: JSON.stringify(body),
  });
}

function tokenDoEmail(): string {
  const m = /token=([A-Za-z0-9_-]+)/.exec(ultimo?.text ?? '');
  assert.ok(m, 'o e-mail tem de trazer o link com o token');
  return m[1] as string;
}

async function criarConta(): Promise<{ orgId: string; email: string }> {
  const { withTenant, pool } = await import('../db/client.ts');
  const { orgs, users } = await import('../db/schema.ts');
  const orgId = randomUUID();
  const email = `reset-${orgId.slice(0, 8)}@qa.profanus.test`;
  await withTenant(orgId, async (tx) => {
    await tx.insert(orgs).values({ id: orgId, name: 'Reset QA', slug: `reset-qa-${orgId.slice(0, 8)}` });
    await tx.insert(users).values({ id: randomUUID(), orgId, email, passwordHash: 'antigo' });
  });
  void pool;
  return { orgId, email };
}

async function apagar(orgId: string): Promise<void> {
  const { db } = await import('../db/client.ts');
  const { orgs } = await import('../db/schema.ts');
  const { eq } = await import('drizzle-orm');
  await db.delete(orgs).where(eq(orgs.id, orgId));
}

test('pedido de e-mail inexistente responde 202 e nao envia nada', { skip: !HAS_DB }, async () => {
  ultimo = null;
  const r = await pedir(req({ email: 'nao-existe-9f2a@qa.profanus.test' }));
  assert.equal(r.status, 202);
  assert.equal(ultimo, null, 'nao se manda e-mail para conta que nao existe');
});

test('pedido de conta real envia o link; confirmar troca a senha e mata o token', { skip: !HAS_DB }, async () => {
  const { orgId, email } = await criarConta();
  try {
    ultimo = null;
    const r1 = await pedir(req({ email }));
    assert.equal(r1.status, 202);
    assert.ok(ultimo, 'o e-mail tem de sair');
    assert.equal((ultimo as Enviado).to[0], email);
    assert.match((ultimo as Enviado).text, /profanus\.test\/redefinir\?token=/);

    const token = tokenDoEmail();
    const r2 = await confirmar(req({ token, password: 'Nova-Senha-2026-forte' }));
    assert.equal(r2.status, 200, 'primeiro uso do token tem de passar');

    const r3 = await confirmar(req({ token, password: 'Outra-Senha-2026-forte' }));
    assert.equal(r3.status, 400, 'o mesmo token nao vale duas vezes');
  } finally {
    await apagar(orgId);
  }
});

test('token inventado e senha fraca sao recusados', { skip: !HAS_DB }, async () => {
  const r1 = await confirmar(req({ token: 'a'.repeat(43), password: 'Nova-Senha-2026-forte' }));
  assert.equal(r1.status, 400);
  const r2 = await confirmar(req({ token: 'a'.repeat(43), password: '123456' }));
  assert.equal(r2.status, 400);
});

test('pedido sem CSRF e recusado com 403 e nao envia e-mail', { skip: !HAS_DB }, async () => {
  const { orgId, email } = await criarConta();
  try {
    ultimo = null;
    const r = await pedir(reqSemCsrf({ email }));
    assert.equal(r.status, 403, 'sem Origin nem token, a rota tem de recusar');
    assert.equal(ultimo, null, 'recusa de CSRF nao dispara e-mail');
  } finally {
    await apagar(orgId);
  }
});

test('limite e por e-mail: um vizinho de IP nao nega reset a outro e-mail', { skip: !HAS_DB }, async () => {
  const a = await criarConta();
  const b = await criarConta();
  const ip = `203.0.113.${1 + Math.floor(Math.random() * 200)}`;
  try {
    // tres pedidos para o mesmo e-mail passam (RESET_MAX_PER_EMAIL = 3)
    for (let i = 0; i < 3; i += 1) {
      const r = await pedir(req({ email: a.email }, ip));
      assert.equal(r.status, 202, `pedido ${i + 1} do mesmo e-mail tem de passar`);
    }
    // o quarto, do mesmo e-mail, bate no limite por e-mail
    const quarto = await pedir(req({ email: a.email }, ip));
    assert.equal(quarto.status, 429, 'o quarto pedido do mesmo e-mail e barrado');
    // e um e-mail diferente, no MESMO IP, continua passando (NAT)
    const outro = await pedir(req({ email: b.email }, ip));
    assert.equal(outro.status, 202, 'outro e-mail no mesmo IP nao pode herdar o bloqueio');
  } finally {
    await apagar(a.orgId);
    await apagar(b.orgId);
  }
});

test('sem enumeracao: conta existente e inexistente recebem a mesma resposta', { skip: !HAS_DB }, async () => {
  const { orgId, email } = await criarConta();
  try {
    const real = await pedir(req({ email }));
    const falso = await pedir(req({ email: 'fantasma-3c71@qa.profanus.test' }));
    assert.equal(real.status, falso.status);
    assert.deepEqual(await real.json(), await falso.json());
  } finally {
    await apagar(orgId);
  }
});

test('token vai hasheado para o banco e a senha nova usa o hash do registro', { skip: !HAS_DB }, async () => {
  const { orgId, email } = await criarConta();
  try {
    ultimo = null;
    await pedir(req({ email }));
    const token = tokenDoEmail();
    const { withTenant } = await import('../db/client.ts');
    const { users } = await import('../db/schema.ts');
    const { eq, sql } = await import('drizzle-orm');
    const { createHash } = await import('node:crypto');
    const { verifyPassword } = await import('../lib/auth.ts');

    const linhas = await withTenant(orgId, (tx) =>
      tx.execute(sql`
        select encode(pr.token_hash, 'hex') as h, pr.expires_at, pr.used_at
        from password_resets pr join users u on u.id = pr.user_id where u.email = ${email}`),
    );
    const linha = linhas.rows[0] as { h: string; expires_at: Date; used_at: Date | null };
    assert.equal(linha.h, createHash('sha256').update(token).digest('hex'), 'so o sha256 fica no banco');
    assert.notEqual(linha.h, token);
    const ttl = new Date(linha.expires_at).getTime() - Date.now();
    assert.ok(ttl > 0 && ttl <= 60 * 60 * 1000, 'TTL curto: no maximo 1 hora');

    const senha = 'Nova-Senha-2026-forte';
    assert.equal((await confirmar(req({ token, password: senha }))).status, 200);
    const [u] = await withTenant(orgId, (tx) =>
      tx.select({ h: users.passwordHash }).from(users).where(eq(users.email, email)),
    );
    assert.ok(u && u.h !== 'antigo' && (await verifyPassword(u.h, senha)), 'senha gravada com o hash de lib/auth');

    const depois = await withTenant(orgId, (tx) =>
      tx.execute(sql`
        select used_at from password_resets pr join users u on u.id = pr.user_id where u.email = ${email}`),
    );
    assert.ok((depois.rows[0] as { used_at: Date | null }).used_at, 'token invalidado ao usar');
  } finally {
    await apagar(orgId);
  }
});

test('token expirado e recusado e a senha nao muda', { skip: !HAS_DB }, async () => {
  const { orgId, email } = await criarConta();
  try {
    ultimo = null;
    await pedir(req({ email }));
    const token = tokenDoEmail();
    const { withTenant } = await import('../db/client.ts');
    const { users } = await import('../db/schema.ts');
    const { eq, sql } = await import('drizzle-orm');
    await withTenant(orgId, (tx) =>
      tx.execute(sql`
        update password_resets set expires_at = now() - interval '1 minute'
        where user_id = (select id from users where email = ${email})`),
    );

    const r = await confirmar(req({ token, password: 'Nova-Senha-2026-forte' }));
    assert.equal(r.status, 400, 'token vencido nao serve');
    const [u] = await withTenant(orgId, (tx) =>
      tx.select({ h: users.passwordHash }).from(users).where(eq(users.email, email)),
    );
    assert.equal(u?.h, 'antigo');
  } finally {
    await apagar(orgId);
  }
});

test('novo pedido invalida o link anterior; confirmar revoga as sessoes do usuario', { skip: !HAS_DB }, async () => {
  const { orgId, email } = await criarConta();
  try {
    const { withTenant } = await import('../db/client.ts');
    const { sessions, users } = await import('../db/schema.ts');
    const { eq, isNull, and } = await import('drizzle-orm');
    const [u] = await withTenant(orgId, (tx) =>
      tx.select({ id: users.id }).from(users).where(eq(users.email, email)),
    );
    assert.ok(u);
    const em1h = new Date(Date.now() + 3_600_000);
    await withTenant(orgId, (tx) =>
      tx.insert(sessions).values({
        userId: u.id,
        tokenHash: Buffer.from(randomUUID().replace(/-/g, ''), 'hex'),
        expiresAt: em1h,
        absoluteExpiresAt: em1h,
      }),
    );

    ultimo = null;
    await pedir(req({ email }));
    const primeiro = tokenDoEmail();
    ultimo = null;
    await pedir(req({ email }));
    const segundo = tokenDoEmail();
    assert.notEqual(primeiro, segundo);
    assert.equal((await confirmar(req({ token: primeiro, password: 'Nova-Senha-2026-forte' }))).status, 400);

    assert.equal((await confirmar(req({ token: segundo, password: 'Nova-Senha-2026-forte' }))).status, 200);
    const vivas = await withTenant(orgId, (tx) =>
      tx
        .select({ id: sessions.id })
        .from(sessions)
        .where(and(eq(sessions.userId, u.id), isNull(sessions.revokedAt))),
    );
    assert.equal(vivas.length, 0, 'nenhuma sessao sobrevive a redefinicao');
  } finally {
    await apagar(orgId);
  }
});
