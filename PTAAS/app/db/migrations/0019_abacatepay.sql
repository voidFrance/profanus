-- 0019 — gateway AbacatePay (Pix transparente): pacotes alinhados a /precos e
-- funções SECURITY DEFINER para confirmação, falha e estorno idempotentes de pagamentos.
--
-- Assim como admin_overview() (0007), credit_confirm_payment(),
-- credit_fail_payment() e credit_refund_payment() precisam ser criadas por um
-- role que bypassa RLS (superuser do container no deploy), pois o webhook do
-- gateway chega sem sessão e credit_payments/credit_wallets/credit_transactions
-- têm FORCE RLS.

-- 1. Catálogo de pacotes alinhado aos planos self-serve de /precos (app/precos/plans.ts).
-- Os pacotes legados (p50/p200/p500) ficam inativos em vez de apagados para
-- preservar referências históricas em credit_payments e testes legados.
UPDATE credit_packages
   SET active = false
 WHERE code IN ('p50', 'p200', 'p500');

INSERT INTO credit_packages (code, name, price_cents, credits, bonus_credits, active, sort) VALUES
  ('essencial', 'Essencial', 9900, 340, 0, true, 1),
  ('continuo',  'Contínuo',  19900, 900, 0, true, 2),
  ('operado',   'Operado',   89900, 2600, 0, true, 3)
ON CONFLICT (code) DO UPDATE
  SET name = EXCLUDED.name,
      price_cents = EXCLUDED.price_cents,
      credits = EXCLUDED.credits,
      bonus_credits = EXCLUDED.bonus_credits,
      active = EXCLUDED.active,
      sort = EXCLUDED.sort;

-- 2. Confirmação atômica e idempotente de um pagamento pendente ou expirado/falho.
-- Credita a carteira e grava o movimento 'purchase' no ledger numa única
-- transação com FOR UPDATE na linha de credit_payments (approved/refunded são terminais).
DROP FUNCTION IF EXISTS credit_confirm_payment(text, text, jsonb);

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

  IF p_expected_amount_cents IS NOT NULL AND p_expected_amount_cents <> v_amount_cents THEN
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
  'Confirma pagamento do gateway (validando valor quando informado) e credita a carteira de forma atômica e idempotente. SECURITY DEFINER: criar como superuser.';

-- 3. Marca pagamento pendente como falho/expirado sem duplicar transições.
CREATE OR REPLACE FUNCTION credit_fail_payment(
  p_gateway text,
  p_gateway_payment_id text,
  p_target_status text,
  p_raw jsonb DEFAULT '{}'::jsonb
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
  v_status text;
BEGIN
  IF p_target_status <> 'failed' THEN
    RAISE EXCEPTION 'credit_fail_payment: status inválido: %', p_target_status;
  END IF;

  SELECT id, org_id, status
    INTO v_payment_id, v_org_id, v_status
    FROM credit_payments
   WHERE gateway = p_gateway
     AND gateway_payment_id = p_gateway_payment_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('outcome', 'not_found');
  END IF;

  IF v_status <> 'pending' THEN
    RETURN jsonb_build_object(
      'outcome', 'noop',
      'paymentId', v_payment_id,
      'orgId', v_org_id,
      'currentStatus', v_status
    );
  END IF;

  UPDATE credit_payments
     SET status = p_target_status,
         raw = COALESCE(raw, '{}'::jsonb) || COALESCE(p_raw, '{}'::jsonb)
   WHERE id = v_payment_id;

  RETURN jsonb_build_object(
    'outcome', 'updated',
    'paymentId', v_payment_id,
    'orgId', v_org_id,
    'status', p_target_status
  );
END;
$$;

COMMENT ON FUNCTION credit_fail_payment(text, text, text, jsonb) IS
  'Atualiza status de pagamento pendente para failed. SECURITY DEFINER: criar como superuser.';

-- 4. Estorna pagamento aprovado de forma atômica e idempotente, debitando o
-- saldo recuperável da carteira e registrando o movimento 'refund' no ledger.
CREATE OR REPLACE FUNCTION credit_refund_payment(
  p_gateway text,
  p_gateway_payment_id text,
  p_raw jsonb DEFAULT '{}'::jsonb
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
  v_credits integer;
  v_status text;
  v_balance integer;
  v_debited integer;
  v_unrecovered integer;
BEGIN
  SELECT id, org_id, credits_granted, status
    INTO v_payment_id, v_org_id, v_credits, v_status
    FROM credit_payments
   WHERE gateway = p_gateway
     AND gateway_payment_id = p_gateway_payment_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('outcome', 'not_found');
  END IF;

  IF v_status = 'refunded' THEN
    SELECT COALESCE(balance, 0) INTO v_balance
      FROM credit_wallets
     WHERE org_id = v_org_id;
    RETURN jsonb_build_object(
      'outcome', 'already_refunded',
      'paymentId', v_payment_id,
      'orgId', v_org_id,
      'balance', COALESCE(v_balance, 0)
    );
  END IF;

  IF v_status <> 'approved' THEN
    RETURN jsonb_build_object(
      'outcome', 'invalid_state',
      'paymentId', v_payment_id,
      'orgId', v_org_id,
      'currentStatus', v_status
    );
  END IF;

  INSERT INTO credit_wallets (org_id, balance)
  VALUES (v_org_id, 0)
  ON CONFLICT (org_id) DO NOTHING;

  SELECT balance INTO v_balance
    FROM credit_wallets
   WHERE org_id = v_org_id
   FOR UPDATE;

  v_debited := LEAST(GREATEST(v_balance, 0), v_credits);
  v_unrecovered := v_credits - v_debited;

  IF v_debited > 0 THEN
    UPDATE credit_wallets
       SET balance = balance - v_debited,
           updated_at = now()
     WHERE org_id = v_org_id
    RETURNING balance INTO v_balance;

    INSERT INTO credit_transactions (org_id, kind, delta, balance_after, reference)
    VALUES (v_org_id, 'refund', -v_debited, v_balance, p_gateway_payment_id);
  END IF;

  UPDATE credit_payments
     SET status = 'refunded',
         raw = COALESCE(raw, '{}'::jsonb) || COALESCE(p_raw, '{}'::jsonb)
   WHERE id = v_payment_id;

  RETURN jsonb_build_object(
    'outcome', 'refunded',
    'paymentId', v_payment_id,
    'orgId', v_org_id,
    'creditsGranted', v_credits,
    'debitedCredits', v_debited,
    'unrecoveredCredits', v_unrecovered,
    'balance', v_balance
  );
END;
$$;

COMMENT ON FUNCTION credit_refund_payment(text, text, jsonb) IS
  'Estorna pagamento aprovado, debita créditos recuperáveis da carteira e registra movimento refund no ledger de forma atômica e idempotente. SECURITY DEFINER: criar como superuser.';
