// Semana 1 — POST /api/internal/deliver e o mailer Resend (fetch mockado, sem rede, sem BD).
// Regra central: falhar o e-mail NÃO falha a entrega; grava `failed` e devolve o link.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { DeliveryNonceClaim } from '../lib/hmac.ts';
import { handleDeliver, type DeliverRun, type DeliverStore, type StoredReport } from '../lib/operator/deliver.ts';
import { createResendMailer, RESEND_ENDPOINT, type FetchLike, type Mailer } from '../lib/mailer.ts';
import { verifyPortalToken } from '../lib/portal-token.ts';
import { sealReport, verifySealedReport } from '../lib/report.ts';
import { signedRequest, useMemoryHmac } from './internal-helpers.ts';

useMemoryHmac();

const ORG = '1f0e0d0c-0b0a-4909-8807-060504030201';
const RUN_DONE = 'c0000000-0000-4000-8000-000000000001';
const RUN_RUNNING = 'c0000000-0000-4000-8000-000000000002';
const PORTAL_SECRET = 'portal-test-secret-0123456789abcdef0123';
const PATH = '/api/internal/deliver';
const BASE = 'https://profanus.test';

type RecordedDelivery = Parameters<DeliverStore['recordDelivery']>[0];

function memoryStore(): DeliverStore & { deliveries: RecordedDelivery[]; sealed: number } {
  const runs = new Map<string, DeliverRun>([
    [RUN_DONE, { id: RUN_DONE, orgId: ORG, state: 'done', assetValue: 'app.example' }],
    [RUN_RUNNING, { id: RUN_RUNNING, orgId: ORG, state: 'running', assetValue: 'app.example' }],
  ]);
  let report: StoredReport | null = null;
  const store = {
    deliveries: [] as RecordedDelivery[],
    sealed: 0,
    async findRun(id: string) {
      return runs.get(id) ?? null;
    },
    async getOrCreateReport(run: DeliverRun): Promise<StoredReport> {
      if (report) return { ...report, reused: true };
      const sealed = sealReport('# Relatório\n\nNenhum achado.\n', { runId: run.id, generatedAt: new Date() });
      store.sealed += 1;
      report = {
        id: 'd0000000-0000-4000-8000-000000000001',
        sha256: sealed.sha256,
        markdown: sealed.markdown,
        createdAt: new Date('2026-11-29T12:00:00Z'),
        reused: false,
      };
      return report;
    },
    async defaultRecipient() {
      return 'owner@cliente.example';
    },
    async recordDelivery(input: RecordedDelivery) {
      store.deliveries.push(input);
      return { id: `e-${store.deliveries.length}`, state: input.state, email: input.email, sentAt: input.sentAt, error: input.error };
    },
  };
  return store;
}

function memoryNonce() {
  const seen = new Map<string, { body: string; status: number | null; createdAt: number }>();
  return {
    async claim(nonce: string, _route: string, rawBody: string): Promise<DeliveryNonceClaim> {
      const prior = seen.get(nonce);
      if (prior === undefined) {
        seen.set(nonce, { body: rawBody, status: null, createdAt: Date.now() });
        return 'fresh';
      }
      if (prior.body !== rawBody) return 'conflict';
      if (prior.status === 200) return 'idempotent';
      if (prior.status === null && Date.now() - prior.createdAt < 600_000) return 'in_progress';
      seen.set(nonce, { body: rawBody, status: null, createdAt: Date.now() });
      return 'fresh';
    },
    async markStatus(nonce: string, status: number) {
      const entry = seen.get(nonce);
      if (entry && entry.status === null) entry.status = status;
    },
  };
}

interface CapturedCall {
  url: string;
  init: RequestInit;
}

function fetchStub(response: () => Response | Promise<Response>): { fetchImpl: FetchLike; calls: CapturedCall[] } {
  const calls: CapturedCall[] = [];
  return {
    calls,
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      return response();
    },
  };
}

interface DeliverBody {
  ok: boolean;
  portalUrl: string;
  report: { sha256: string; reused: boolean };
  delivery: { state: 'sent' | 'failed'; error: string | null };
}

async function deliver(
  store: DeliverStore,
  mailer: Mailer,
  body: unknown,
  sig?: string | null,
  nonce = memoryNonce(),
): Promise<Response> {
  return handleDeliver(signedRequest(PATH, body, { sig }), {
    store,
    mailer,
    nonce,
    baseUrl: BASE,
    portalSecret: PORTAL_SECRET,
  });
}

test('HMAC: sem assinatura ou assinatura inválida → 401, nada entregue', async () => {
  const store = memoryStore();
  const { fetchImpl, calls } = fetchStub(() => Response.json({ id: 'x' }));
  const mailer = createResendMailer({ apiKey: 're_test', fetchImpl });

  const missing = await deliver(store, mailer, { run_id: RUN_DONE }, null);
  assert.equal(missing.status, 401);
  const invalid = await deliver(store, mailer, { run_id: RUN_DONE }, '0'.repeat(64));
  assert.equal(invalid.status, 401);

  assert.equal(store.deliveries.length, 0);
  assert.equal(store.sealed, 0);
  assert.equal(calls.length, 0);
});

test('envio com sucesso grava sent, anexa o .md e o link abre o portal da org', async () => {
  const store = memoryStore();
  const { fetchImpl, calls } = fetchStub(() => Response.json({ id: 'resend-123' }));
  const mailer = createResendMailer({ apiKey: 're_test', fetchImpl, from: 'Profanus <t@profanus.test>' });

  const res = await deliver(store, mailer, { run_id: RUN_DONE });
  assert.equal(res.status, 200);
  const body = (await res.json()) as DeliverBody;
  assert.equal(body.delivery.state, 'sent');
  assert.equal(body.delivery.error, null);
  assert.equal(store.deliveries.length, 1);
  assert.equal(store.deliveries[0]?.state, 'sent');
  assert.equal(store.deliveries[0]?.providerId, 'resend-123');
  assert.equal(store.deliveries[0]?.email, 'owner@cliente.example');

  // Link: <base>/p/<token>, token válido para a org do run.
  assert.ok(body.portalUrl.startsWith(`${BASE}/p/`));
  const token = body.portalUrl.slice(`${BASE}/p/`.length);
  const claims = await verifyPortalToken(token, { secret: PORTAL_SECRET });
  assert.equal(claims.ok, true);
  assert.equal(claims.ok && claims.orgId, ORG);

  // Pedido ao Resend: endpoint, Bearer, link no corpo e .md selado em anexo.
  assert.equal(calls.length, 1);
  const call = calls[0] as CapturedCall;
  assert.equal(call.url, RESEND_ENDPOINT);
  assert.equal(call.init.method, 'POST');
  assert.equal(new Headers(call.init.headers).get('authorization'), 'Bearer re_test');
  const payload = JSON.parse(String(call.init.body)) as {
    to: string[];
    subject: string;
    text: string;
    html: string;
    attachments: Array<{ filename: string; content: string }>;
  };
  assert.deepEqual(payload.to, ['owner@cliente.example']);
  assert.match(payload.subject, /relatório está pronto/);
  assert.ok(payload.text.includes(body.portalUrl));
  assert.equal(payload.attachments.length, 1);
  const attached = Buffer.from(payload.attachments[0]?.content ?? '', 'base64').toString('utf8');
  const check = verifySealedReport(attached);
  assert.equal(check.ok, true);
  assert.equal(check.ok && check.runId, RUN_DONE);
  assert.equal(check.ok && check.sha256, body.report.sha256);
  assert.match(payload.attachments[0]?.filename ?? '', /^profanus-.+\.md$/);
});

test('replay do mesmo nonce/corpo não reenvia e-mail nem duplica entrega', async () => {
  const store = memoryStore();
  const { fetchImpl, calls } = fetchStub(() => Response.json({ id: 'resend-replay' }));
  const mailer = createResendMailer({ apiKey: 're_test', fetchImpl });
  const nonce = memoryNonce();
  const ts = Math.floor(Date.now() / 1000);
  const body = { run_id: RUN_DONE };

  const first = await handleDeliver(signedRequest(PATH, body, { ts, nonce: 'replay-nonce-1' }), {
    store,
    mailer,
    nonce,
    baseUrl: BASE,
    portalSecret: PORTAL_SECRET,
  });
  assert.equal(first.status, 200);
  assert.equal(((await first.json()) as DeliverBody & { idempotent: boolean }).idempotent, false);

  const replay = await handleDeliver(signedRequest(PATH, body, { ts, nonce: 'replay-nonce-1' }), {
    store,
    mailer,
    nonce,
    baseUrl: BASE,
    portalSecret: PORTAL_SECRET,
  });
  assert.equal(replay.status, 200);
  assert.deepEqual(await replay.json(), { ok: true, idempotent: true });
  assert.equal(store.deliveries.length, 1);
  assert.equal(calls.length, 1);
});

test('erro antes do claim não rebaixa nonce já concluído', async () => {
  const store = memoryStore();
  const marks: Array<[string, number]> = [];
  const nonce = {
    claim: async (): Promise<DeliveryNonceClaim> => 'idempotent',
    markStatus: async (value: string, status: number) => {
      marks.push([value, status]);
    },
  };
  const broken: DeliverStore = {
    ...store,
    async findRun() {
      throw new Error('db indisponível');
    },
  };
  const res = await handleDeliver(signedRequest(PATH, { run_id: RUN_DONE }), {
    store: broken,
    mailer: createResendMailer({ apiKey: 're_test', fetchImpl: async () => Response.json({}) }),
    nonce,
    baseUrl: BASE,
    portalSecret: PORTAL_SECRET,
  });
  assert.equal(res.status, 500);
  assert.deepEqual(marks, []);
});

test('falha de e-mail deixa o nonce repetível, sem falso sucesso idempotente', async () => {
  const store = memoryStore();
  const nonce = memoryNonce();
  const ts = Math.floor(Date.now() / 1000);
  const body = { run_id: RUN_DONE };
  let fail = true;
  const mailer: Mailer = async () =>
    fail ? { ok: false, error: 'Resend fora do ar' } : { ok: true, providerId: 'resend-ok' };

  const first = await handleDeliver(signedRequest(PATH, body, { ts, nonce: 'retry-nonce-1' }), {
    store,
    mailer,
    nonce,
    baseUrl: BASE,
    portalSecret: PORTAL_SECRET,
  });
  assert.equal(first.status, 200);
  assert.equal(((await first.json()) as DeliverBody).delivery.state, 'failed');

  fail = false;
  const retry = await handleDeliver(signedRequest(PATH, body, { ts, nonce: 'retry-nonce-1' }), {
    store,
    mailer,
    nonce,
    baseUrl: BASE,
    portalSecret: PORTAL_SECRET,
  });
  assert.equal(retry.status, 200);
  const retryBody = (await retry.json()) as DeliverBody & { idempotent: boolean };
  assert.equal(retryBody.idempotent, false);
  assert.equal(retryBody.delivery.state, 'sent');
  assert.equal(store.deliveries.length, 2);
});

test('Resend devolve erro → entrega 200 com state failed e o link para copiar', async () => {
  const store = memoryStore();
  const { fetchImpl } = fetchStub(() => Response.json({ message: 'domain not verified' }, { status: 403 }));
  const mailer = createResendMailer({ apiKey: 're_test', fetchImpl });

  const res = await deliver(store, mailer, { run_id: RUN_DONE, email: 'Cliente@Example.com' });
  assert.equal(res.status, 200);
  const body = (await res.json()) as DeliverBody;
  assert.equal(body.ok, true);
  assert.equal(body.delivery.state, 'failed');
  assert.match(body.delivery.error ?? '', /403/);
  assert.ok(body.portalUrl.startsWith(`${BASE}/p/v1.`));
  assert.equal(store.deliveries[0]?.state, 'failed');
  assert.equal(store.deliveries[0]?.email, 'cliente@example.com');
  // O erro gravado nunca leva o token.
  const token = body.portalUrl.split('/p/')[1] ?? '';
  assert.ok(!(store.deliveries[0]?.error ?? '').includes(token));
});

test('falha de rede ou fetch que atira → failed, entrega não rebenta', async () => {
  const store = memoryStore();
  const mailer = createResendMailer({
    apiKey: 're_test',
    fetchImpl: async () => {
      throw new TypeError('fetch failed');
    },
  });
  const res = await deliver(store, mailer, { run_id: RUN_DONE });
  assert.equal(res.status, 200);
  const body = (await res.json()) as DeliverBody;
  assert.equal(body.delivery.state, 'failed');
  assert.match(body.delivery.error ?? '', /rede/);
});

test('sem RESEND_API_KEY → failed sem chamar a rede, link devolvido', async () => {
  const prev = process.env.RESEND_API_KEY;
  delete process.env.RESEND_API_KEY;
  try {
    const store = memoryStore();
    const { fetchImpl, calls } = fetchStub(() => Response.json({ id: 'nunca' }));
    const mailer = createResendMailer({ fetchImpl });
    const res = await deliver(store, mailer, { run_id: RUN_DONE });
    assert.equal(res.status, 200);
    const body = (await res.json()) as DeliverBody;
    assert.equal(body.delivery.state, 'failed');
    assert.match(body.delivery.error ?? '', /RESEND_API_KEY/);
    assert.ok(body.portalUrl.includes('/p/'));
    assert.equal(calls.length, 0);
  } finally {
    if (prev !== undefined) process.env.RESEND_API_KEY = prev;
  }
});

test('segunda entrega reutiliza o relatório selado (mesmo sha256, um só selo)', async () => {
  const store = memoryStore();
  const { fetchImpl } = fetchStub(() => Response.json({ id: 'r' }));
  const mailer = createResendMailer({ apiKey: 're_test', fetchImpl });
  const a = (await (await deliver(store, mailer, { run_id: RUN_DONE })).json()) as DeliverBody;
  const b = (await (await deliver(store, mailer, { run_id: RUN_DONE })).json()) as DeliverBody;
  assert.equal(a.report.reused, false);
  assert.equal(b.report.reused, true);
  assert.equal(a.report.sha256, b.report.sha256);
  assert.equal(store.sealed, 1);
  assert.equal(store.deliveries.length, 2);
});

test('run inexistente → 404; run ainda a correr → 409', async () => {
  const store = memoryStore();
  const mailer = createResendMailer({ apiKey: 're_test', fetchImpl: async () => Response.json({}) });
  const missing = await deliver(store, mailer, { run_id: 'c0000000-0000-4000-8000-0000000000ff' });
  assert.equal(missing.status, 404);
  const running = await deliver(store, mailer, { run_id: RUN_RUNNING });
  assert.equal(running.status, 409);
  assert.equal(store.deliveries.length, 0);
});
