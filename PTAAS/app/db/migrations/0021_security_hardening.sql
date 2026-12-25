-- 0021 — endurecimento de segurança (DB):
--   1. Revoga EXECUTE FROM PUBLIC nas funções SECURITY DEFINER de pagamento e
--      falha fechada em credit_confirm_payment quando p_expected_amount_cents IS NULL/<=0.
--   2. Substitui as policies permissivas users_auth_lookup / api_keys_auth_lookup
--      (fail-open quando app.org_id está vazio) por funções SECURITY DEFINER estreitas.
--   3. Garante imutabilidade de reports (DELETE só cascata), consents,
--      credit_transactions e authorizations (UPDATE só revogação / pdf_sha256 inicial).
--   4. Adiciona CHECK constraints em credit_* e endurece credit_close_run() e run_gate_check().
-- Idempotente.

-- 1. Pagamentos: fail-closed no montante e EXECUTE restrito -----------------
CREATE OR REPLACE FUNCTION credit_confirm_payment(
  p_gateway text,
  p_gateway_payment_id text,
  p_raw jsonb DEFAULT '{}'::jsonb,
  p_expected_amount_cents integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_payment_id uuid;
  v_org_id uuid;
  v_amount_cents integer;
  v_credits integer;
  v_status text;
  v_balance integer;
BEGIN
  SELECT id, org_id, amount_cents, credits_granted, status
    INTO v_payment_id, v_org_id, v_amount_cents, v_credits, v_status
    FROM credit_payments
   WHERE gateway = p_gateway
     AND gateway_payment_id = p_gateway_payment_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('outcome', 'not_found');
  END IF;

  IF v_status = 'approved' THEN
    SELECT COALESCE(balance, 0) INTO v_balance
      FROM credit_wallets
     WHERE org_id = v_org_id;
    RETURN jsonb_build_object(
      'outcome', 'already_approved',
      'paymentId', v_payment_id,
      'orgId', v_org_id,
      'creditsGranted', v_credits,
      'balance', COALESCE(v_balance, 0)
    );
  END IF;

  IF v_status NOT IN ('pending', 'failed') THEN
    RETURN jsonb_build_object(
      'outcome', 'invalid_state',
      'paymentId', v_payment_id,
      'orgId', v_org_id,
      'currentStatus', v_status
    );
  END IF;

  IF p_expected_amount_cents IS NULL
     OR p_expected_amount_cents <= 0
     OR p_expected_amount_cents <> v_amount_cents THEN
    RETURN jsonb_build_object(
      'outcome', 'amount_mismatch',
      'paymentId', v_payment_id,
      'orgId', v_org_id,
      'expectedAmountCents', v_amount_cents,
      'receivedAmountCents', p_expected_amount_cents
    );
  END IF;

  UPDATE credit_payments
     SET status = 'approved',
         confirmed_at = now(),
         raw = COALESCE(raw, '{}'::jsonb) || COALESCE(p_raw, '{}'::jsonb)
   WHERE id = v_payment_id;

  INSERT INTO credit_wallets (org_id, balance)
  VALUES (v_org_id, 0)
  ON CONFLICT (org_id) DO NOTHING;

  UPDATE credit_wallets
     SET balance = balance + v_credits,
         updated_at = now()
   WHERE org_id = v_org_id
  RETURNING balance INTO v_balance;

  INSERT INTO credit_transactions (org_id, kind, delta, balance_after, reference)
  VALUES (v_org_id, 'purchase', v_credits, v_balance, p_gateway_payment_id);

  RETURN jsonb_build_object(
    'outcome', 'confirmed',
    'paymentId', v_payment_id,
    'orgId', v_org_id,
    'creditsGranted', v_credits,
    'balance', v_balance
  );
END;
$$;

REVOKE ALL ON FUNCTION credit_confirm_payment(text, text, jsonb, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION credit_fail_payment(text, text, text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION credit_refund_payment(text, text, jsonb) FROM PUBLIC;

-- 2. Lookup estreito de auth (substitui policies fail-open) -----------------
CREATE OR REPLACE FUNCTION auth_lookup_user_by_email(p_email text)
RETURNS TABLE (
  id uuid,
  org_id uuid,
  email text,
  role text,
  password_hash text,
  org_name text,
  org_slug text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT u.id, u.org_id, u.email::text, u.role, u.password_hash, o.name, o.slug
    FROM users u
    JOIN orgs o ON o.id = u.org_id
   WHERE u.email = lower(trim(p_email))
   LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION auth_lookup_user_is_admin(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE((SELECT u.is_admin FROM users u WHERE u.id = p_user_id), false);
$$;

CREATE OR REPLACE FUNCTION auth_lookup_user_org_by_id(p_user_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT u.org_id FROM users u WHERE u.id = p_user_id LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION auth_lookup_session(p_token_hash bytea, p_now timestamptz)
RETURNS TABLE (
  session_id uuid,
  user_id uuid,
  org_id uuid,
  email text,
  role text,
  org_name text,
  org_slug text,
  expires_at timestamptz,
  absolute_expires_at timestamptz,
  revoked_at timestamptz,
  last_seen timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT s.id, u.id, u.org_id, u.email::text, u.role, o.name, o.slug,
         s.expires_at, s.absolute_expires_at, s.revoked_at, s.last_seen
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    JOIN orgs o ON o.id = u.org_id
   WHERE s.token_hash = p_token_hash
     AND s.revoked_at IS NULL
     AND s.expires_at > p_now
     AND s.absolute_expires_at > p_now
   LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION auth_lookup_api_key(p_key_hash bytea, p_now timestamptz)
RETURNS TABLE (
  key_id uuid,
  org_id uuid,
  user_id uuid,
  name text,
  prefix text,
  scopes text[],
  expires_at timestamptz,
  revoked_at timestamptz,
  last_used_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT k.id, k.org_id, k.user_id, k.name, k.prefix, k.scopes,
         k.expires_at, k.revoked_at, k.last_used_at
    FROM api_keys k
   WHERE k.key_hash = p_key_hash
     AND k.revoked_at IS NULL
     AND (k.expires_at IS NULL OR k.expires_at > p_now)
   LIMIT 1;
$$;

REVOKE ALL ON FUNCTION auth_lookup_user_by_email(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION auth_lookup_user_is_admin(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION auth_lookup_user_org_by_id(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION auth_lookup_session(bytea, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION auth_lookup_api_key(bytea, timestamptz) FROM PUBLIC;

DROP POLICY IF EXISTS users_auth_lookup ON users;
DROP POLICY IF EXISTS api_keys_auth_lookup ON api_keys;

-- 3. Imutabilidade (reports, consents, credit_transactions, authorizations) -
CREATE OR REPLACE FUNCTION reports_immutable() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'reports is immutable: UPDATE is forbidden';
  END IF;
  IF TG_OP = 'DELETE'
     AND EXISTS (SELECT 1 FROM runs WHERE id = OLD.run_id)
     AND EXISTS (SELECT 1 FROM orgs WHERE id = OLD.org_id) THEN
    RAISE EXCEPTION 'reports is immutable: DELETE is forbidden';
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS reports_no_update ON reports;
DROP TRIGGER IF EXISTS reports_no_update_delete ON reports;
CREATE TRIGGER reports_no_update_delete
  BEFORE UPDATE OR DELETE ON reports
  FOR EACH ROW EXECUTE FUNCTION reports_immutable();

CREATE OR REPLACE FUNCTION consents_append_only() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'consents is append-only: UPDATE is forbidden';
  END IF;
  IF TG_OP = 'DELETE'
     AND EXISTS (SELECT 1 FROM users WHERE id = OLD.user_id)
     AND EXISTS (SELECT 1 FROM orgs WHERE id = OLD.org_id) THEN
    RAISE EXCEPTION 'consents is append-only: DELETE is forbidden';
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS consents_no_update_delete ON consents;
CREATE TRIGGER consents_no_update_delete
  BEFORE UPDATE OR DELETE ON consents
  FOR EACH ROW EXECUTE FUNCTION consents_append_only();

CREATE OR REPLACE FUNCTION credit_transactions_append_only() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'credit_transactions is append-only: UPDATE is forbidden';
  END IF;
  IF TG_OP = 'DELETE'
     AND EXISTS (SELECT 1 FROM orgs WHERE id = OLD.org_id) THEN
    RAISE EXCEPTION 'credit_transactions is append-only: DELETE is forbidden';
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS credit_transactions_no_update_delete ON credit_transactions;
CREATE TRIGGER credit_transactions_no_update_delete
  BEFORE UPDATE OR DELETE ON credit_transactions
  FOR EACH ROW EXECUTE FUNCTION credit_transactions_append_only();

CREATE OR REPLACE FUNCTION authorizations_immutable() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF EXISTS (SELECT 1 FROM assets WHERE id = OLD.asset_id)
       AND EXISTS (SELECT 1 FROM orgs WHERE id = OLD.org_id) THEN
      RAISE EXCEPTION 'authorizations is immutable: DELETE is forbidden';
    END IF;
    RETURN OLD;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.org_id IS DISTINCT FROM OLD.org_id
     OR NEW.asset_id IS DISTINCT FROM OLD.asset_id
     OR NEW.signed_by_name IS DISTINCT FROM OLD.signed_by_name
     OR NEW.signed_by_role IS DISTINCT FROM OLD.signed_by_role
     OR NEW.signed_by_doc IS DISTINCT FROM OLD.signed_by_doc
     OR NEW.signed_by_email IS DISTINCT FROM OLD.signed_by_email
     OR NEW.window_from IS DISTINCT FROM OLD.window_from
     OR NEW.window_to IS DISTINCT FROM OLD.window_to
     OR NEW.max_rps IS DISTINCT FROM OLD.max_rps
     OR NEW.methods IS DISTINCT FROM OLD.methods
     OR NEW.exclusions IS DISTINCT FROM OLD.exclusions
     OR NEW.terms_version IS DISTINCT FROM OLD.terms_version
     OR NEW.accepted_at IS DISTINCT FROM OLD.accepted_at
     OR NEW.accepted_ip IS DISTINCT FROM OLD.accepted_ip
     OR NEW.accepted_ua IS DISTINCT FROM OLD.accepted_ua
     OR NEW.declared_powers IS DISTINCT FROM OLD.declared_powers
     OR NEW.notified_provider IS DISTINCT FROM OLD.notified_provider
     OR NEW.letter_version IS DISTINCT FROM OLD.letter_version THEN
    RAISE EXCEPTION 'authorizations is immutable: signed fields cannot be updated';
  END IF;

  IF NEW.pdf_sha256 IS DISTINCT FROM OLD.pdf_sha256
     AND OLD.pdf_sha256 <> repeat('0', 64) THEN
    RAISE EXCEPTION 'authorizations is immutable: pdf_sha256 already sealed';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS authorizations_no_tamper ON authorizations;
CREATE TRIGGER authorizations_no_tamper
  BEFORE UPDATE OR DELETE ON authorizations
  FOR EACH ROW EXECUTE FUNCTION authorizations_immutable();

-- 4. CHECK constraints em credit_* ------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'credit_wallets_balance_nonneg') THEN
    ALTER TABLE credit_wallets ADD CONSTRAINT credit_wallets_balance_nonneg CHECK (balance >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'credit_reservations_amount_pos') THEN
    ALTER TABLE credit_reservations ADD CONSTRAINT credit_reservations_amount_pos CHECK (amount > 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'credit_reservations_state_check') THEN
    ALTER TABLE credit_reservations ADD CONSTRAINT credit_reservations_state_check
      CHECK (state IN ('reserved', 'settled', 'refunded'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'credit_transactions_kind_check') THEN
    ALTER TABLE credit_transactions ADD CONSTRAINT credit_transactions_kind_check
      CHECK (kind IN ('purchase', 'bonus', 'reservation', 'settlement', 'refund', 'adjustment'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'credit_payments_amount_pos') THEN
    ALTER TABLE credit_payments ADD CONSTRAINT credit_payments_amount_pos CHECK (amount_cents > 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'credit_payments_credits_pos') THEN
    ALTER TABLE credit_payments ADD CONSTRAINT credit_payments_credits_pos CHECK (credits_granted > 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'credit_payments_status_check') THEN
    ALTER TABLE credit_payments ADD CONSTRAINT credit_payments_status_check
      CHECK (status IN ('pending', 'approved', 'failed', 'refunded'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'credit_packages_nonneg') THEN
    ALTER TABLE credit_packages ADD CONSTRAINT credit_packages_nonneg
      CHECK (price_cents >= 0 AND credits >= 0 AND bonus_credits >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'credit_costs_nonneg') THEN
    ALTER TABLE credit_costs ADD CONSTRAINT credit_costs_nonneg CHECK (credits >= 0);
  END IF;
END $$;

-- 5. credit_close_run() e run_gate_check() endurecidos ----------------------
CREATE OR REPLACE FUNCTION credit_close_run(
  p_run_id uuid,
  p_outcome text,
  p_org_id uuid DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql VOLATILE AS $$
DECLARE
  v_org uuid;
  v_amount integer;
  v_state text;
  v_run_state text;
  v_balance integer;
BEGIN
  IF p_outcome NOT IN ('done', 'error') THEN
    RAISE EXCEPTION 'credit_close_run: outcome invalido: %', p_outcome;
  END IF;

  SELECT state INTO v_run_state
    FROM runs
   WHERE id = p_run_id
     AND (p_org_id IS NULL OR org_id = p_org_id);

  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  IF p_outcome = 'error' AND v_run_state = 'done' THEN
    RAISE EXCEPTION 'credit_close_run: nao e possivel estornar um run done';
  END IF;

  SELECT r.org_id, r.amount, r.state
    INTO v_org, v_amount, v_state
  FROM credit_reservations r
  WHERE r.run_id = p_run_id
    AND (p_org_id IS NULL OR r.org_id = p_org_id)
  FOR UPDATE;

  IF NOT FOUND OR v_state <> 'reserved' THEN
    RETURN 0;
  END IF;

  IF p_outcome = 'error' THEN
    UPDATE credit_wallets
       SET balance = balance + v_amount, updated_at = now()
     WHERE org_id = v_org
    RETURNING balance INTO v_balance;
    INSERT INTO credit_transactions (org_id, kind, delta, balance_after, reference)
      VALUES (v_org, 'refund', v_amount, v_balance, p_run_id::text);
    UPDATE credit_reservations
       SET state = 'refunded', settled_at = now()
     WHERE run_id = p_run_id;
  ELSE
    SELECT balance INTO v_balance FROM credit_wallets WHERE org_id = v_org;
    INSERT INTO credit_transactions (org_id, kind, delta, balance_after, reference)
      VALUES (v_org, 'settlement', 0, v_balance, p_run_id::text);
    UPDATE credit_reservations
       SET state = 'settled', settled_at = now()
     WHERE run_id = p_run_id;
  END IF;

  RETURN v_amount;
END;
$$;

CREATE OR REPLACE FUNCTION run_gate_check(p_run_id uuid) RETURNS text
  LANGUAGE plpgsql STABLE SECURITY INVOKER AS $$
DECLARE
  r runs%ROWTYPE;
  a authorizations%ROWTYPE;
  s assets%ROWTYPE;
  v_scope jsonb;
BEGIN
  SELECT * INTO r FROM runs WHERE id = p_run_id;
  IF NOT FOUND THEN
    RETURN 'scope_mismatch';
  END IF;

  IF r.authorization_id IS NOT NULL THEN
    SELECT * INTO a
      FROM authorizations
     WHERE id = r.authorization_id
       AND asset_id = r.asset_id
       AND org_id = r.org_id;
    IF NOT FOUND OR a.revoked_at IS NOT NULL THEN
      RETURN 'authorization_revoked';
    END IF;
    IF now() < a.window_from OR now() > a.window_to THEN
      RETURN 'authorization_window';
    END IF;

    SELECT * INTO s FROM assets WHERE id = r.asset_id AND org_id = r.org_id;
    IF NOT FOUND OR s.verified_at IS NULL
       OR s.verification_expires_at IS NULL OR s.verification_expires_at <= now() THEN
      RETURN 'ownership_expired';
    END IF;
  ELSE
    SELECT * INTO s FROM assets WHERE id = r.asset_id AND org_id = r.org_id;
    IF NOT FOUND THEN
      RETURN 'ownership_expired';
    END IF;
  END IF;

  IF r.scope_canonical IS NOT NULL OR r.scope_sha256 IS NOT NULL THEN
    IF r.scope_canonical IS NULL OR r.scope_sha256 IS NULL
       OR encode(sha256(convert_to(r.scope_canonical, 'UTF8')), 'hex') <> r.scope_sha256 THEN
      RETURN 'scope_mismatch';
    END IF;
    BEGIN
      v_scope := r.scope_canonical::jsonb;
    EXCEPTION WHEN others THEN
      RETURN 'scope_mismatch';
    END;
    IF s.verified_ip IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements_text(
        COALESCE(v_scope -> 'verified_ips', '[]'::jsonb)) AS ip(v)
      WHERE ip.v = host(s.verified_ip)
    ) THEN
      RETURN 'ip_changed';
    END IF;
  END IF;

  RETURN 'ok';
END;
$$;

-- 6. Privilégios mínimos explícitos -----------------------------------------
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['pf_app', 'rls'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION credit_confirm_payment(text, text, jsonb, integer) TO %I', r);
      EXECUTE format('GRANT EXECUTE ON FUNCTION credit_fail_payment(text, text, text, jsonb) TO %I', r);
      EXECUTE format('GRANT EXECUTE ON FUNCTION credit_refund_payment(text, text, jsonb) TO %I', r);
      EXECUTE format('GRANT EXECUTE ON FUNCTION auth_lookup_user_by_email(text) TO %I', r);
      EXECUTE format('GRANT EXECUTE ON FUNCTION auth_lookup_user_is_admin(uuid) TO %I', r);
      EXECUTE format('GRANT EXECUTE ON FUNCTION auth_lookup_user_org_by_id(uuid) TO %I', r);
      EXECUTE format('GRANT EXECUTE ON FUNCTION auth_lookup_session(bytea, timestamptz) TO %I', r);
      EXECUTE format('GRANT EXECUTE ON FUNCTION auth_lookup_api_key(bytea, timestamptz) TO %I', r);
      EXECUTE format('REVOKE DELETE ON reports FROM %I', r);
      EXECUTE format('REVOKE UPDATE, DELETE ON consents FROM %I', r);
      EXECUTE format('REVOKE UPDATE, DELETE ON credit_transactions FROM %I', r);
      EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON terms_versions FROM %I', r);
      EXECUTE format('GRANT SELECT ON terms_versions TO %I', r);
    END IF;
  END LOOP;
END $$;
