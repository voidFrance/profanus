-- 0002 — chaves de API, fases do motor, evidência, idempotência e auditoria append-only.
-- Idempotente: pode correr em cima de uma base já com 0001 (e voltar a correr sem efeito).

-- 1. chaves de API ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS api_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  name text NOT NULL,
  prefix text NOT NULL,
  key_hash bytea NOT NULL UNIQUE,
  scopes text[] NOT NULL DEFAULT '{read,write}'::text[],
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  expires_at timestamptz,
  revoked_at timestamptz,
  rotated_from uuid,
  replaced_by uuid
);

CREATE INDEX IF NOT EXISTS api_keys_org_id_idx ON api_keys (org_id);
CREATE INDEX IF NOT EXISTS api_keys_prefix_idx ON api_keys (prefix);

-- 2. fases do motor --------------------------------------------------------
CREATE TABLE IF NOT EXISTS phases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  run_id uuid NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  name text NOT NULL,
  ordinal integer NOT NULL DEFAULT 0,
  state text NOT NULL DEFAULT 'pending',
  started_at timestamptz,
  finished_at timestamptz,
  counters jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE UNIQUE INDEX IF NOT EXISTS phases_run_id_name_idx ON phases (run_id, name);
CREATE INDEX IF NOT EXISTS phases_org_id_idx ON phases (org_id);

-- 3. evidência -------------------------------------------------------------
CREATE TABLE IF NOT EXISTS evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  run_id uuid NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  finding_id uuid REFERENCES findings(id) ON DELETE CASCADE,
  path text NOT NULL,
  sha256 text NOT NULL,
  mime text,
  bytes integer,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS evidence_run_id_idx ON evidence (run_id);
CREATE INDEX IF NOT EXISTS evidence_org_id_idx ON evidence (org_id);

-- 4. idempotência ----------------------------------------------------------
CREATE TABLE IF NOT EXISTS idempotency_keys (
  org_id uuid NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  route text NOT NULL,
  key text NOT NULL,
  request_hash text,
  status integer NOT NULL,
  response jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (org_id, route, key)
);

CREATE INDEX IF NOT EXISTS idempotency_keys_expires_at_idx ON idempotency_keys (expires_at);

-- 5. planos de referência (idempotente) -----------------------------------
INSERT INTO plans (code, name, price_cents, runs_per_month) VALUES
  ('free', 'Free', 0, 2),
  ('solo', 'Solo', 4900, 25),
  ('team', 'Team', 14900, 100)
ON CONFLICT (code) DO NOTHING;

-- 6. audit_log append-only -------------------------------------------------
-- UPDATE é sempre recusado. DELETE directo também; a única excepção é a remoção em
-- cascata da org (o pai já não existe quando o filho é apagado), para testes/offboarding.
CREATE OR REPLACE FUNCTION audit_log_append_only() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'audit_log is append-only: UPDATE is forbidden';
  END IF;
  IF TG_OP = 'DELETE' AND EXISTS (SELECT 1 FROM orgs WHERE id = OLD.org_id) THEN
    RAISE EXCEPTION 'audit_log is append-only: DELETE is forbidden';
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS audit_log_no_update_delete ON audit_log;
CREATE TRIGGER audit_log_no_update_delete
  BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_append_only();
