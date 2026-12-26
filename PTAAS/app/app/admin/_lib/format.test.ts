import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  MAX_CREDIT_AMOUNT,
  REASON_MAX_LENGTH,
  REASON_MIN_LENGTH,
  STALE_QUEUE_THRESHOLD_SECONDS,
  buildOrgsCsv,
  computeSignedDelta,
  csvCell,
  deriveOrgHealth,
  filterAndSortOrgs,
  formatInt,
  formatPendingAge,
  formatPendingNote,
  isAdminOrgDetailData,
  isAdminOverviewData,
  isQueueStale,
  isValidUuid,
  normalizeRunsByState,
  parsePositiveInt,
  validateCreditForm,
  type AdminOrgListItem,
  type AdminOverviewData,
} from "./format.ts";

const VALID_UUID = "550e8400-e29b-41d4-a716-446655440000";

function makeOverview(
  overrides: Partial<Record<keyof AdminOverviewData, unknown>> = {},
): Record<string, unknown> {
  return {
    generatedAt: "2026-12-02T22:00:00.000Z",
    orgs: 12,
    users: 48,
    runsByState: { queued: 3, running: 2, done: 120 },
    runs24h: 19,
    oldestPendingSeconds: 420,
    creditsSettled24h: 350,
    ...overrides,
  };
}

describe("isQueueStale", () => {
  it("retorna false no limite ou abaixo de 900s", () => {
    assert.equal(STALE_QUEUE_THRESHOLD_SECONDS, 900);
    assert.equal(isQueueStale(0), false);
    assert.equal(isQueueStale(899), false);
    assert.equal(isQueueStale(900), false);
  });

  it("retorna true estritamente acima de 900s", () => {
    assert.equal(isQueueStale(901), true);
    assert.equal(isQueueStale(1279), true);
  });

  it("retorna false para valores inválidos, negativos ou não finitos", () => {
    assert.equal(isQueueStale(Number.NaN), false);
    assert.equal(isQueueStale(-1), false);
    assert.equal(isQueueStale(Number.POSITIVE_INFINITY), false);
    assert.equal(isQueueStale(Number.NEGATIVE_INFINITY), false);
  });
});

describe("formatPendingAge", () => {
  it("formata segundos, minutos, horas e valores não positivos/não finitos", () => {
    assert.equal(formatPendingAge(0), "0 s");
    assert.equal(formatPendingAge(-10), "0 s");
    assert.equal(formatPendingAge(Number.NaN), "0 s");
    assert.equal(formatPendingAge(Number.POSITIVE_INFINITY), "0 s");
    assert.equal(formatPendingAge(45), "45 s");
    assert.equal(formatPendingAge(65), "1m 05s");
    assert.equal(formatPendingAge(900), "15m 00s");
    assert.equal(formatPendingAge(1279), "21m 19s");
    assert.equal(formatPendingAge(3660), "1h 01m");
  });
});

describe("formatPendingNote", () => {
  it("indica fila livre para 0, negativos e não finitos", () => {
    assert.equal(formatPendingNote(0), "fila livre");
    assert.equal(formatPendingNote(-10), "fila livre");
    assert.equal(formatPendingNote(Number.NaN), "fila livre");
  });

  it("indica limite de 15m até 900s e alerta acima de 15m depois de 900s", () => {
    assert.equal(formatPendingNote(300), "300 s · limite 15m");
    assert.equal(formatPendingNote(900), "900 s · limite 15m");
    assert.equal(formatPendingNote(901), "acima de 15m · 901 s");
    assert.equal(formatPendingNote(1279), "acima de 15m · 1.279 s");
  });
});

describe("formatInt", () => {
  it("formata inteiros em pt-BR e normaliza -0 / não finitos", () => {
    assert.equal(formatInt(0), "0");
    assert.equal(formatInt(-0), "0");
    assert.equal(formatInt(Number.NaN), "0");
    assert.equal(formatInt(1279), "1.279");
  });
});

describe("normalizeRunsByState", () => {
  it("retorna lista vazia e total 0 para objeto vazio", () => {
    assert.deepEqual(normalizeRunsByState({}), {
      entries: [],
      total: 0,
    });
  });

  it("aceita chaves abertas/customizadas, ordena desc por contagem e asc por localeCompare pt-BR, somando o total exato", () => {
    const result = normalizeRunsByState({
      queued_ext: 4,
      done: 12,
      alpha: 4,
      zeta: 1,
      beta: 4,
      ácido: 4,
    });

    assert.deepEqual(result.entries, [
      { state: "done", count: 12 },
      { state: "ácido", count: 4 },
      { state: "alpha", count: 4 },
      { state: "beta", count: 4 },
      { state: "queued_ext", count: 4 },
      { state: "zeta", count: 1 },
    ]);
    assert.equal(result.total, 29);
  });

  it("ignora contagens não finitas e normaliza -0 para 0", () => {
    const result = normalizeRunsByState({
      valid: 5,
      zero: -0,
      brokenNaN: Number.NaN,
      brokenInf: Number.POSITIVE_INFINITY,
    });

    assert.deepEqual(result.entries, [
      { state: "valid", count: 5 },
      { state: "zero", count: 0 },
    ]);
    assert.equal(Object.is(result.entries[1]?.count, 0), true);
    assert.equal(result.total, 5);
  });
});

describe("parsePositiveInt e computeSignedDelta", () => {
  const invalidInputs = [
    "",
    "   ",
    "0",
    "00",
    "010",
    "-10",
    "+10",
    "1.5",
    "10abc",
    "1 0",
    "999999999999999999999999",
  ];

  it("rejeita entradas inválidas em parsePositiveInt e computeSignedDelta", () => {
    for (const raw of invalidInputs) {
      assert.equal(parsePositiveInt(raw), null, `parsePositiveInt(${JSON.stringify(raw)})`);
      assert.equal(
        computeSignedDelta("grant", raw),
        null,
        `computeSignedDelta("grant", ${JSON.stringify(raw)})`,
      );
      assert.equal(
        computeSignedDelta("revoke", raw),
        null,
        `computeSignedDelta("revoke", ${JSON.stringify(raw)})`,
      );
    }
  });

  it("aceita inteiros positivos e aplica o sinal conforme a direção", () => {
    assert.equal(parsePositiveInt("100"), 100);
    assert.equal(parsePositiveInt("  100  "), 100);
    assert.equal(computeSignedDelta("grant", "100"), 100);
    assert.equal(computeSignedDelta("revoke", "100"), -100);
  });

  it("respeita o limite MAX_CREDIT_AMOUNT (aceita 2_147_483_647 e rejeita 2_147_483_648)", () => {
    assert.equal(MAX_CREDIT_AMOUNT, 2_147_483_647);

    const maxAmount = String(MAX_CREDIT_AMOUNT);
    const overMaxAmount = String(MAX_CREDIT_AMOUNT + 1);

    assert.equal(parsePositiveInt(maxAmount), 2_147_483_647);
    assert.equal(computeSignedDelta("grant", maxAmount), 2_147_483_647);
    assert.equal(computeSignedDelta("revoke", maxAmount), -2_147_483_647);

    assert.equal(parsePositiveInt(overMaxAmount), null);
    assert.equal(computeSignedDelta("grant", overMaxAmount), null);
    assert.equal(computeSignedDelta("revoke", overMaxAmount), null);
  });
});

describe("isValidUuid", () => {
  it("valida UUIDs com ou sem espaços nas pontas", () => {
    assert.equal(isValidUuid(VALID_UUID), true);
    assert.equal(isValidUuid(`  ${VALID_UUID.toUpperCase()}  `), true);
    assert.equal(isValidUuid(""), false);
    assert.equal(isValidUuid("not-a-uuid"), false);
  });
});

describe("validateCreditForm", () => {
  it("rejeita UUID vazio ou inválido", () => {
    const emptyUuid = validateCreditForm({
      orgId: "   ",
      direction: "grant",
      amount: "100",
      reason: "Ajuste operacional",
    });
    assert.equal(emptyUuid.ok, false);
    assert.equal(emptyUuid.payload, null);
    assert.equal(emptyUuid.firstInvalidField, "orgId");
    assert.ok(emptyUuid.errors.orgId);

    const invalidUuid = validateCreditForm({
      orgId: "org-123",
      direction: "grant",
      amount: "100",
      reason: "Ajuste operacional",
    });
    assert.equal(invalidUuid.ok, false);
    assert.equal(invalidUuid.firstInvalidField, "orgId");
    assert.ok(invalidUuid.errors.orgId);
  });

  it("rejeita quantidade vazia, zero, decimal, negativa ou acima de MAX_CREDIT_AMOUNT", () => {
    for (const amount of ["", "0", "1.5", "-10", String(MAX_CREDIT_AMOUNT + 1)]) {
      const result = validateCreditForm({
        orgId: VALID_UUID,
        direction: "grant",
        amount,
        reason: "Ajuste operacional",
      });
      assert.equal(result.ok, false, `amount=${JSON.stringify(amount)}`);
      assert.equal(result.payload, null, `amount=${JSON.stringify(amount)}`);
      assert.equal(result.firstInvalidField, "amount");
      assert.ok(result.errors.amount);
    }

    const overMaxRevoke = validateCreditForm({
      orgId: VALID_UUID,
      direction: "revoke",
      amount: "2147483648",
      reason: "Ajuste operacional",
    });
    assert.equal(overMaxRevoke.ok, false);
    assert.equal(overMaxRevoke.payload, null);
    assert.equal(overMaxRevoke.firstInvalidField, "amount");
    assert.ok(overMaxRevoke.errors.amount);
  });

  it("rejeita motivo abaixo de 3 caracteres (inclusive somente espaços) ou acima de 200 caracteres", () => {
    assert.equal(REASON_MIN_LENGTH, 3);
    assert.equal(REASON_MAX_LENGTH, 200);

    for (const reason of ["", "   ", "ab", "  ab  ", "x".repeat(REASON_MAX_LENGTH + 1)]) {
      const result = validateCreditForm({
        orgId: VALID_UUID,
        direction: "grant",
        amount: "50",
        reason,
      });
      assert.equal(result.ok, false, `reason.length=${reason.length}`);
      assert.equal(result.firstInvalidField, "reason");
      assert.ok(result.errors.reason);
    }
  });

  it("respeita a ordem de firstInvalidField: orgId -> amount -> reason", () => {
    const allInvalid = validateCreditForm({
      orgId: "invalido",
      direction: "grant",
      amount: "0",
      reason: " ",
    });
    assert.equal(allInvalid.ok, false);
    assert.equal(allInvalid.firstInvalidField, "orgId");
    assert.ok(allInvalid.errors.orgId);
    assert.ok(allInvalid.errors.amount);
    assert.ok(allInvalid.errors.reason);

    const amountAndReasonInvalid = validateCreditForm({
      orgId: VALID_UUID,
      direction: "revoke",
      amount: "-5",
      reason: "ok",
    });
    assert.equal(amountAndReasonInvalid.ok, false);
    assert.equal(amountAndReasonInvalid.firstInvalidField, "amount");
    assert.equal(amountAndReasonInvalid.errors.orgId, undefined);
    assert.ok(amountAndReasonInvalid.errors.amount);
    assert.ok(amountAndReasonInvalid.errors.reason);

    const onlyReasonInvalid = validateCreditForm({
      orgId: VALID_UUID,
      direction: "revoke",
      amount: "10",
      reason: "ab",
    });
    assert.equal(onlyReasonInvalid.ok, false);
    assert.equal(onlyReasonInvalid.firstInvalidField, "reason");
    assert.equal(onlyReasonInvalid.errors.orgId, undefined);
    assert.equal(onlyReasonInvalid.errors.amount, undefined);
    assert.ok(onlyReasonInvalid.errors.reason);
  });

  it("aceita payloads válidos de grant e revoke com trim aplicado e limites exatos de motivo", () => {
    const grantResult = validateCreditForm({
      orgId: `  ${VALID_UUID}  `,
      direction: "grant",
      amount: "  100  ",
      reason: "  abc  ",
    });
    assert.deepEqual(grantResult, {
      ok: true,
      payload: {
        orgId: VALID_UUID,
        delta: 100,
        reason: "abc",
      },
      errors: {},
      firstInvalidField: null,
    });

    const maxReason = "m".repeat(REASON_MAX_LENGTH);
    const revokeResult = validateCreditForm({
      orgId: `\t${VALID_UUID}\n`,
      direction: "revoke",
      amount: " 250 ",
      reason: `  ${maxReason}  `,
    });
    assert.deepEqual(revokeResult, {
      ok: true,
      payload: {
        orgId: VALID_UUID,
        delta: -250,
        reason: maxReason,
      },
      errors: {},
      firstInvalidField: null,
    });
  });
});

describe("isAdminOverviewData", () => {
  it("aceita payload válido com runsByState vazio ou com chaves abertas arbitrárias", () => {
    assert.equal(isAdminOverviewData(makeOverview({ runsByState: {} })), true);
    assert.equal(
      isAdminOverviewData(
        makeOverview({
          runsByState: {
            queued_ext: 3,
            custom_pipeline_stage: 0,
            archived_v2: 41,
          },
        }),
      ),
      true,
    );
  });

  it("rejeita null, primitivos, arrays e campos obrigatórios ausentes", () => {
    assert.equal(isAdminOverviewData(null), false);
    assert.equal(isAdminOverviewData(undefined), false);
    assert.equal(isAdminOverviewData("overview"), false);
    assert.equal(isAdminOverviewData([]), false);
    assert.equal(isAdminOverviewData(makeOverview({ generatedAt: "   " })), false);

    const requiredFields: (keyof AdminOverviewData)[] = [
      "generatedAt",
      "orgs",
      "users",
      "runsByState",
      "runs24h",
      "oldestPendingSeconds",
      "creditsSettled24h",
    ];

    for (const field of requiredFields) {
      const candidate = makeOverview();
      delete candidate[field];
      assert.equal(isAdminOverviewData(candidate), false, `missing ${field}`);
    }
  });

  it("rejeita números não finitos e runsByState como array ou não objeto", () => {
    assert.equal(isAdminOverviewData(makeOverview({ orgs: Number.NaN })), false);
    assert.equal(isAdminOverviewData(makeOverview({ users: Number.POSITIVE_INFINITY })), false);
    assert.equal(
      isAdminOverviewData(makeOverview({ oldestPendingSeconds: Number.NEGATIVE_INFINITY })),
      false,
    );
    assert.equal(isAdminOverviewData(makeOverview({ runs24h: Number.NaN })), false);
    assert.equal(
      isAdminOverviewData(makeOverview({ creditsSettled24h: Number.POSITIVE_INFINITY })),
      false,
    );
    assert.equal(
      isAdminOverviewData(makeOverview({ runsByState: { queued: Number.NaN } })),
      false,
    );
    assert.equal(
      isAdminOverviewData(makeOverview({ runsByState: { queued: Number.POSITIVE_INFINITY } })),
      false,
    );
    assert.equal(isAdminOverviewData(makeOverview({ runsByState: [] })), false);
    assert.equal(isAdminOverviewData(makeOverview({ runsByState: null })), false);
  });
});

describe("CRM helpers (orgs, filtros e CSV)", () => {
  const NOW = Date.parse("2026-12-26T04:00:00.000Z");
  const orgs: AdminOrgListItem[] = [
    {
      id: "11111111-1111-1111-1111-111111111111",
      name: "Alfa Sec",
      slug: "alfa-sec",
      balance: 150,
      runs30d: 4,
      lastRun: { at: "2026-12-25T10:00:00.000Z", state: "done" },
      createdAt: "2026-11-01T00:00:00.000Z",
    },
    {
      id: "22222222-2222-2222-2222-222222222222",
      name: "Beta Labs",
      slug: "beta-labs",
      balance: 0,
      runs30d: 0,
      lastRun: null,
      createdAt: "2026-12-24T00:00:00.000Z",
    },
    {
      id: "33333333-3333-3333-3333-333333333333",
      name: "Gama Pay",
      slug: "gama-pay",
      balance: 300,
      runs30d: 0,
      lastRun: { at: "2026-10-01T00:00:00.000Z", state: "done" },
      createdAt: "2026-09-01T00:00:00.000Z",
    },
    {
      id: "44444444-4444-4444-4444-444444444444",
      name: "Delta Cloud",
      slug: "delta-cloud",
      balance: 50,
      runs30d: 1,
      lastRun: { at: "2026-12-26T03:55:00.000Z", state: "running" },
      createdAt: "2026-12-25T00:00:00.000Z",
    },
  ];

  it("classifica status de saúde corretamente", () => {
    const queue = new Set<string>([orgs[3]!.id]);
    assert.equal(deriveOrgHealth(orgs[0]!, queue, NOW), "active");
    assert.equal(deriveOrgHealth(orgs[1]!, queue, NOW), "zero_balance");
    assert.equal(deriveOrgHealth(orgs[2]!, queue, NOW), "dormant");
    assert.equal(deriveOrgHealth(orgs[3]!, queue, NOW), "running");
  });

  it("filtra por segmento, busca textual e ordena", () => {
    const queue = new Set<string>();
    const zero = filterAndSortOrgs(orgs, {
      query: "",
      segment: "zero_balance",
      sort: "newest",
      activeQueueOrgIds: queue,
      nowMs: NOW,
    });
    assert.equal(zero.length, 1);
    assert.equal(zero[0]!.slug, "beta-labs");

    const byBalance = filterAndSortOrgs(orgs, {
      query: "",
      segment: "all",
      sort: "balance_desc",
      activeQueueOrgIds: queue,
      nowMs: NOW,
    });
    assert.equal(byBalance[0]!.slug, "gama-pay");
    assert.equal(byBalance[3]!.slug, "beta-labs");

    const bySearch = filterAndSortOrgs(orgs, {
      query: "33333333",
      segment: "all",
      sort: "newest",
      activeQueueOrgIds: queue,
      nowMs: NOW,
    });
    assert.equal(bySearch.length, 1);
    assert.equal(bySearch[0]!.name, "Gama Pay");
  });

  it("neutraliza formula injection no CSV", () => {
    assert.equal(csvCell("=CMD|' /C calc'!A0"), "\"'=CMD|' /C calc'!A0\"");
    assert.equal(csvCell("+123"), "\"'+123\"");
    assert.equal(csvCell('a "b"'), '"a ""b"""');
    const csv = buildOrgsCsv([orgs[0]!], new Set());
    assert.ok(csv.startsWith('"id","nome","slug"'));
    assert.ok(csv.includes('"alfa-sec"'));
  });

  it("valida shape básico de ficha detalhada", () => {
    assert.equal(isAdminOrgDetailData(null), false);
    assert.equal(
      isAdminOrgDetailData({
        org: { id: "1", name: "X" },
        wallet: { balance: 10 },
        members: [],
        assets: [],
        runs: [],
        findingsSummary: {},
        creditTransactions: [],
        auditEntries: [],
      }),
      true,
    );
  });
});
