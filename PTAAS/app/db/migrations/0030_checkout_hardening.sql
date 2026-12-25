-- 0030 — endurecimento do checkout Pix (idempotente):
--   1. credit_confirm_payment() passa a falhar fechado se p_expected_amount_cents
--      for NULL, <= 0 ou divergir de amount_cents, e aceita confirmação tardia
--      a partir de ('pending', 'failed').
--   2. Restringe EXECUTE da função SECURITY DEFINER aos roles do app (rls, pf_app).
--   3. Reativa o pacote p50 (teste avulso · 50 créditos, anunciado em /, /precos,
--      no modal e na migration 0023). Não altera p200/p500.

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

COMMENT ON FUNCTION credit_confirm_payment(text, text, jsonb, integer) IS
  'Confirma pagamento do gateway (fail-closed sem valor exato > 0), aceita recuperação de failed e credita a carteira de forma atômica e idempotente. SECURITY DEFINER: criar como superuser.';

REVOKE ALL ON FUNCTION credit_confirm_payment(text, text, jsonb, integer) FROM PUBLIC;

DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['rls', 'pf_app'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format(
        'GRANT EXECUTE ON FUNCTION credit_confirm_payment(text, text, jsonb, integer) TO %I',
        r
      );
    END IF;
  END LOOP;
END $$;

INSERT INTO credit_packages (code, name, price_cents, credits, bonus_credits, active, sort)
VALUES ('p50', 'Teste avulso · 50 créditos', 5000, 50, 0, true, 4)
ON CONFLICT (code) DO UPDATE
  SET name = EXCLUDED.name,
      price_cents = EXCLUDED.price_cents,
      credits = EXCLUDED.credits,
      bonus_credits = EXCLUDED.bonus_credits,
      active = EXCLUDED.active,
      sort = EXCLUDED.sort;
