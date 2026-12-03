-- 0011 — entrega ao cliente: relatório selado, entregas por e-mail, portal por link mágico.
-- Idempotente: pode correr em cima de uma base 0001–0010 e voltar a correr sem efeito.
-- Veio da worktree sem1 como 0004; renumerado para 0011 (0004–0010 já existiam).

-- 1. plano pedido pelo operador ---------------------------------------------
-- POST /api/internal/run grava o plano do cliente no run (nulo nos runs de sessão).
ALTER TABLE runs ADD COLUMN IF NOT EXISTS plan text REFERENCES plans(code);

-- 2. revogação do portal por org -------------------------------------------
-- Tokens de /p/<token> emitidos ATÉ este instante (iat <= portal_revoked_before)
-- deixam de abrir. Revogar todos os links de uma org:
--   UPDATE orgs SET portal_revoked_before = now() WHERE slug = '<slug>';
-- Revogar tudo, de todas as orgs: rodar PROFANUS_PORTAL_SECRET.
ALTER TABLE orgs ADD COLUMN IF NOT EXISTS portal_revoked_before timestamptz;

-- 3. relatórios selados ----------------------------------------------------
-- Um por run. `sha256` é o hash do corpo (tudo depois do front-matter); o `.md`
-- guardado é exatamente o que foi entregue, front-matter incluído.
CREATE TABLE IF NOT EXISTS reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  run_id uuid NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  markdown text NOT NULL,
  bytes integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS reports_run_id_idx ON reports (run_id);
CREATE INDEX IF NOT EXISTS reports_org_id_created_at_idx ON reports (org_id, created_at DESC);

-- O que foi entregue não muda: UPDATE é sempre recusado (DELETE só por cascata do run/org).
CREATE OR REPLACE FUNCTION reports_immutable() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'reports is immutable: UPDATE is forbidden';
END;
$$;

DROP TRIGGER IF EXISTS reports_no_update ON reports;
CREATE TRIGGER reports_no_update
  BEFORE UPDATE ON reports
  FOR EACH ROW EXECUTE FUNCTION reports_immutable();

-- 4. entregas --------------------------------------------------------------
-- Uma linha por tentativa de envio. `failed` não é erro da entrega: o operador
-- recebe o link na resposta HTTP e envia-o à mão.
CREATE TABLE IF NOT EXISTS deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  run_id uuid NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  report_id uuid REFERENCES reports(id) ON DELETE SET NULL,
  email text NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  state text NOT NULL CHECK (state IN ('sent', 'failed')),
  error text,
  provider_id text
);

CREATE INDEX IF NOT EXISTS deliveries_run_id_sent_at_idx ON deliveries (run_id, sent_at DESC);
CREATE INDEX IF NOT EXISTS deliveries_org_id_sent_at_idx ON deliveries (org_id, sent_at DESC);

-- 5. RLS por org_id (igual a db/policies.sql) -------------------------------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['reports', 'deliveries']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', t || '_tenant_isolation', t);
    EXECUTE format(
      'CREATE POLICY %I ON %I USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id())',
      t || '_tenant_isolation', t);
  END LOOP;
END $$;

-- 6. lookup do operador ----------------------------------------------------
-- /api/internal/run e /api/internal/deliver recebem só asset_id / run_id: a org
-- descobre-se pela linha. Só SELECT, só com app.operator = 'on' posto localmente
-- na transação (db/client.ts: withOperatorLookup). Escrita continua presa ao tenant.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid
    WHERE c.relname = 'assets' AND p.polname = 'assets_operator_lookup'
  ) THEN
    CREATE POLICY assets_operator_lookup ON assets FOR SELECT
      USING (current_setting('app.operator', true) = 'on');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid
    WHERE c.relname = 'runs' AND p.polname = 'runs_operator_lookup'
  ) THEN
    CREATE POLICY runs_operator_lookup ON runs FOR SELECT
      USING (current_setting('app.operator', true) = 'on');
  END IF;
END $$;

-- 7. privilégios ------------------------------------------------------------
-- Como 0009: o role do app muda por ambiente (pf_app em produção, rls no banco
-- de teste). Em produção não há default privileges, daí o GRANT explícito.
-- reports é imutável (gatilho): UPDATE nem é concedido.
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['pf_app', 'rls'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('GRANT SELECT, INSERT, DELETE ON reports TO %I', r);
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON deliveries TO %I', r);
    END IF;
  END LOOP;
END $$;
