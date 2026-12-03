-- Row Level Security for every tenant-scoped table (org_id).
-- Ronda 04 (28/11/2026): endurecido e provado contra Postgres 16 real.
--
-- Regras que este ficheiro garante:
--   1. Tabelas de tenant com FORCE RLS (o owner também é filtrado).
--   2. app_org_id() devolve NULL quando a variável não está posta -> zero linhas,
--      em vez de ERROR (current_setting(x) sem missing_ok rebenta a query).
--   3. coverage não tem org_id: isola-se pelo run, via EXISTS (e o RLS de runs aplica-se).
--   4. sessions/orgs/plans/rate_limits são globais por desenho (ver nota no fim).

-- 1. helper ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_org_id() RETURNS uuid
  LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.org_id', true), '')::uuid
$$;

-- 2. tabelas com org_id ----------------------------------------------------
-- to_regclass: este ficheiro pode correr antes das migrações que criam as tabelas
-- novas (api_keys/phases/evidence/idempotency_keys); não rebenta, aplica o resto.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'users','assets','subscriptions','runs','findings','audit_log',
    'api_keys','phases','evidence','idempotency_keys',
    'credit_wallets','credit_transactions','credit_reservations','credit_payments',
    'authorizations','consents','reports','deliveries'
  ]
  LOOP
    IF to_regclass(t) IS NULL THEN
      CONTINUE;
    END IF;
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', t || '_tenant_isolation', t);
    EXECUTE format(
      'CREATE POLICY %I ON %I USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id())',
      t || '_tenant_isolation', t);
  END LOOP;
END $$;

-- 3. coverage: isolada pelo run --------------------------------------------
ALTER TABLE coverage ENABLE ROW LEVEL SECURITY;
ALTER TABLE coverage FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS coverage_tenant_isolation ON coverage;
CREATE POLICY coverage_tenant_isolation ON coverage
  USING (EXISTS (SELECT 1 FROM runs r WHERE r.id = coverage.run_id AND r.org_id = app_org_id()))
  WITH CHECK (EXISTS (SELECT 1 FROM runs r WHERE r.id = coverage.run_id AND r.org_id = app_org_id()));

-- 4. notas de desenho
-- sessions: procurada por token_hash antes de haver org (login), por isso não é filtrada por
--   org; quem a lê tem de o fazer por hash (índice único) e nunca por id sequencial.
-- orgs/plans/rate_limits: globais por desenho. credit_packages/credit_costs: idem (config viva).

-- users: a autenticação procura por e-mail ANTES de existir org (sem app.org_id).
-- Sem esta política permissiva, o FORCE RLS faz o login devolver sempre "credenciais inválidas".
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid
    WHERE c.relname = 'users' AND p.polname = 'users_auth_lookup'
  ) THEN
    CREATE POLICY users_auth_lookup ON users FOR SELECT USING (app_org_id() IS NULL);
  END IF;
END $$;

-- api_keys: a chave é procurada pelo hash ANTES de se conhecer a org (é isso que a revela).
-- Só SELECT fica aberto quando não há org; escrita/rotação/revogação passam por
-- withTenant(orgId) e ficam presas à policy de tenant.
DO $$
BEGIN
  IF to_regclass('api_keys') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid
    WHERE c.relname = 'api_keys' AND p.polname = 'api_keys_auth_lookup'
  ) THEN
    CREATE POLICY api_keys_auth_lookup ON api_keys FOR SELECT USING (app_org_id() IS NULL);
  END IF;
END $$;

-- assets/runs: o operador (HMAC, /api/internal/deliver) só recebe o id; a org
-- descobre-se pela linha. Só SELECT e só com app.operator = 'on' posto na transação
-- (withOperatorLookup em db/client.ts). Esquecer withTenant NÃO abre isto.
DO $$
BEGIN
  IF to_regclass('assets') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid
    WHERE c.relname = 'assets' AND p.polname = 'assets_operator_lookup'
  ) THEN
    CREATE POLICY assets_operator_lookup ON assets FOR SELECT
      USING (current_setting('app.operator', true) = 'on');
  END IF;
  IF to_regclass('runs') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid
    WHERE c.relname = 'runs' AND p.polname = 'runs_operator_lookup'
  ) THEN
    CREATE POLICY runs_operator_lookup ON runs FOR SELECT
      USING (current_setting('app.operator', true) = 'on');
  END IF;
END $$;
