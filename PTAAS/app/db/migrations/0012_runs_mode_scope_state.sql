-- 0012 — runs: modo (live|fixture), escopo canônico, CHECK de estado e re-checagem do portão.
-- Idempotente. Estados observados no código: pending, running, done, error; 'cancelled'
-- é o novo terminal (cancelamento do operador, só de runs pending).

ALTER TABLE runs ADD COLUMN IF NOT EXISTS mode text NOT NULL DEFAULT 'live';
ALTER TABLE runs DROP CONSTRAINT IF EXISTS runs_mode_check;
ALTER TABLE runs ADD CONSTRAINT runs_mode_check CHECK (mode IN ('live', 'fixture'));

-- scope.json canônico (bytes exatos cujo sha256 está em scope_sha256).
ALTER TABLE runs ADD COLUMN IF NOT EXISTS scope_canonical text;

-- Falha alto (23514) se existir linha com estado fora do conjunto: não se corrige em silêncio.
ALTER TABLE runs DROP CONSTRAINT IF EXISTS runs_state_check;
ALTER TABLE runs ADD CONSTRAINT runs_state_check
  CHECK (state IN ('pending', 'running', 'done', 'error', 'cancelled'));

-- Portão do worker: 'ok' ou o código do primeiro impedimento. SECURITY INVOKER:
-- corre sob o RLS do chamador (app.org_id posto na transação), nunca vê outra org.
-- Run sem autorização (portão desligado, ver runs.authorization_id) devolve 'ok'.
CREATE OR REPLACE FUNCTION run_gate_check(p_run_id uuid) RETURNS text
  LANGUAGE plpgsql STABLE SECURITY INVOKER AS $$
DECLARE
  r runs%ROWTYPE;
  a authorizations%ROWTYPE;
  s assets%ROWTYPE;
BEGIN
  SELECT * INTO r FROM runs WHERE id = p_run_id;
  IF NOT FOUND THEN
    RETURN 'scope_mismatch';
  END IF;

  IF r.authorization_id IS NOT NULL THEN
    SELECT * INTO a FROM authorizations WHERE id = r.authorization_id;
    IF NOT FOUND OR a.revoked_at IS NOT NULL THEN
      RETURN 'authorization_revoked';
    END IF;
    IF now() < a.window_from OR now() > a.window_to THEN
      RETURN 'authorization_window';
    END IF;

    SELECT * INTO s FROM assets WHERE id = r.asset_id;
    IF NOT FOUND OR s.verified_at IS NULL
       OR s.verification_expires_at IS NULL OR s.verification_expires_at <= now() THEN
      RETURN 'ownership_expired';
    END IF;
  ELSE
    SELECT * INTO s FROM assets WHERE id = r.asset_id;
  END IF;

  IF r.scope_canonical IS NOT NULL OR r.scope_sha256 IS NOT NULL THEN
    IF r.scope_canonical IS NULL OR r.scope_sha256 IS NULL
       OR encode(sha256(convert_to(r.scope_canonical, 'UTF8')), 'hex') <> r.scope_sha256 THEN
      RETURN 'scope_mismatch';
    END IF;
    IF s.verified_ip IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements_text(
        COALESCE(r.scope_canonical::jsonb -> 'verified_ips', '[]'::jsonb)) AS ip(v)
      WHERE ip.v = host(s.verified_ip)
    ) THEN
      RETURN 'ip_changed';
    END IF;
  END IF;

  RETURN 'ok';
END;
$$;

COMMENT ON FUNCTION run_gate_check(uuid) IS
  'ok | authorization_revoked | authorization_window | ownership_expired | scope_mismatch | ip_changed. SECURITY INVOKER (sob RLS).';

REVOKE ALL ON FUNCTION run_gate_check(uuid) FROM PUBLIC;
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['pf_app', 'rls'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION run_gate_check(uuid) TO %I', r);
    END IF;
  END LOOP;
END $$;
