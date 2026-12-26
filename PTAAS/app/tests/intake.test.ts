import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  accountsFileAllowed,
  intakeAudit,
  IntakeError,
  parseIntake,
} from "../lib/intake.ts";
import { canonicalScope, scopeSha256, type Scope } from "../lib/scope.ts";

const HOST = "app.exemplo.com";

function account(name: string, id: string) {
  return {
    name,
    role: name === "bruno" ? "admin" : "user",
    id,
    username: name,
    password: `segredo-${name}`,
    loginUrl: "/login",
    markerUrl: `/u/${id}`,
    marker: `${name}@exemplo.com`,
    capture: "cookie",
  };
}

test("intake vazio nao gera accounts", () => {
  assert.equal(parseIntake(null, HOST), null);
  assert.deepEqual(parseIntake({ classes: ["public"], accounts: [account("unused", "1")] }, HOST), {
    classes: ["public"], base: "https://" + HOST, accounts: [], surface: {},
  });
  assert.equal(accountsFileAllowed(null, "canon", "sha"), false);
});

test("scope aceita o perfil avulso", () => {
  const scope: Scope = {
    v: 1,
    run_id: "11111111-1111-1111-1111-111111111111",
    org_id: "22222222-2222-2222-2222-222222222222",
    asset_id: "33333333-3333-3333-3333-333333333333",
    authorization_id: "44444444-4444-4444-4444-444444444444",
    mode: "live",
    profile: "avulso",
    asset_kind: "domain",
    host: HOST,
    verified_ips: [],
    ports: [443],
    methods: ["GET", "HEAD"],
    exclusions: [],
    max_rps: 5,
    window_from: "2026-12-24T00:00:00Z",
    window_to: "2026-12-25T00:00:00Z",
    issued_at: "2026-12-24T00:00:00Z",
    terms_version: "2026-12-03",
    letter_version: "2026-12-03",
  };
  assert.equal(canonicalScope(scope).includes('"profile":"avulso"'), true);
  assert.equal(accountsFileAllowed(parseIntake(null, HOST), canonicalScope(scope), scopeSha256(scope)), false);
});

test("idor com duas contas fica no surface e a senha sai do audit", () => {
  const raw = {
    classes: ["idor"],
    accounts: [account("alice", "1"), account("bruno", "2")],
    idorUrl: "/api/users/{id}",
  };
  const intake = parseIntake(raw, HOST);
  assert.ok(intake);
  assert.deepEqual(intake?.surface.idor, ["{base}/api/users/{id}"]);
  assert.equal(intake?.accounts.length, 2);
  assert.match(intake?.accounts[0]?.login.body ?? "", /password=segredo-alice/);
  const audit = JSON.stringify(intakeAudit(raw));
  const scope: Scope = {
    v: 1,
    run_id: "11111111-1111-1111-1111-111111111111",
    org_id: "22222222-2222-2222-2222-222222222222",
    asset_id: "33333333-3333-3333-3333-333333333333",
    authorization_id: "44444444-4444-4444-4444-444444444444",
    mode: "live",
    profile: "standard",
    asset_kind: "domain",
    host: HOST,
    verified_ips: [],
    ports: [443],
    methods: ["GET", "HEAD"],
    exclusions: [],
    max_rps: 5,
    window_from: "2026-12-24T00:00:00Z",
    window_to: "2026-12-25T00:00:00Z",
    issued_at: "2026-12-24T00:00:00Z",
    terms_version: "2026-12-03",
    letter_version: "2026-12-03",
  };
  assert.equal(audit.includes("segredo-alice"), false);
  assert.equal(canonicalScope(scope).includes("segredo"), false);
});

test("url em outro host e recusada", () => {
  assert.throws(
    () => parseIntake({
      classes: ["graphql"],
      graphqlUrl: "https://outro.exemplo/graphql",
    }, HOST),
    (err: unknown) => err instanceof IntakeError && err.message === "url fora do host autorizado",
  );
});

test("idor com uma conta repete a razao do motor", () => {
  assert.throws(
    () => parseIntake({
      classes: ["idor"],
      accounts: [account("alice", "1")],
      idorUrl: "/api/users/{id}",
    }, HOST),
    (err: unknown) => err instanceof IntakeError && err.message === "precisa de 2 contas com marcador (tem 1)",
  );
});

test("o worker so leva o arquivo se o scope bater", () => {
  const scope: Scope = {
    v: 1,
    run_id: "11111111-1111-1111-1111-111111111111",
    org_id: "22222222-2222-2222-2222-222222222222",
    asset_id: "33333333-3333-3333-3333-333333333333",
    authorization_id: "44444444-4444-4444-4444-444444444444",
    mode: "live",
    profile: "standard",
    asset_kind: "domain",
    host: HOST,
    verified_ips: [],
    ports: [443],
    methods: ["GET"],
    exclusions: [],
    max_rps: 5,
    window_from: "2026-12-24T00:00:00Z",
    window_to: "2026-12-25T00:00:00Z",
    issued_at: "2026-12-24T00:00:00Z",
    terms_version: "2026-12-03",
    letter_version: "2026-12-03",
  };
  const canonical = canonicalScope(scope);
  const sha = scopeSha256(scope);
  assert.equal(accountsFileAllowed(null, canonical, sha), false);
  assert.equal(accountsFileAllowed({ base: "https://app.exemplo.com" }, canonical, sha), true);
  const wrong = createHash("sha256").update("outro", "utf8").digest("hex");
  assert.equal(accountsFileAllowed({ base: "x" }, canonical, wrong), false);
});

test("formulário vazio ou com porta alternativa não autoriza a execução", () => {
  for (const raw of [{}, { classes: [] }, { classes: "public" },
    { classes: ["graphql"], graphqlUrl: "https://app.exemplo.com:8443/api" }]) {
    assert.throws(() => parseIntake(raw, HOST), IntakeError);
  }
});
