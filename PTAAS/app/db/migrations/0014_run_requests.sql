-- 0014 — pedidos de run (fluxo operado): o cliente pede, o operador decide e cria o run.
-- Idempotente. RLS por org como as demais (db/policies.sql, 0009).
CREATE TABLE IF NOT EXISTS run_requests (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id          uuid NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  asset_id        uuid NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  kind            text NOT NULL CHECK (kind IN ('scan', 'retest')),
  retest_of       uuid REFERENCES runs(id),
  profile         text NOT NULL CHECK (profile IN ('quick', 'standard', 'deep')),
  note            text CHECK (note IS NULL OR length(note) <= 2000),
  state           text NOT NULL DEFAULT 'requested'
                  CHECK (state IN ('requested', 'accepted', 'rejected', 'fulfilled', 'cancelled')),
  requested_by    uuid REFERENCES users(id),
  decided_by      text,
  decided_at      timestamptz,
  decision_reason text,
  run_id          uuid UNIQUE REFERENCES runs(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS run_requests_org_id_created_at_idx ON run_requests (org_id, created_at DESC);
-- no máximo um pedido aberto por ativo.
CREATE UNIQUE INDEX IF NOT EXISTS run_requests_open_asset_idx
  ON run_requests (asset_id) WHERE state IN ('requested', 'accepted');

ALTER TABLE run_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE run_requests FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS run_requests_tenant_isolation ON run_requests;
CREATE POLICY run_requests_tenant_isolation ON run_requests
  USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());

-- lookup do operador (só SELECT, app.operator = 'on'), como assets/runs em 0011.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid
    WHERE c.relname = 'run_requests' AND p.polname = 'run_requests_operator_lookup'
  ) THEN
    CREATE POLICY run_requests_operator_lookup ON run_requests FOR SELECT
      USING (current_setting('app.operator', true) = 'on');
  END IF;
END $$;

DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['pf_app', 'rls'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON run_requests TO %I', r);
    END IF;
  END LOOP;
END $$;
