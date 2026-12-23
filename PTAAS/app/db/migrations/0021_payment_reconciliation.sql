-- 0021 — reconciliação automática de pagamentos Pix pendentes (AbacatePay).
--
-- Adiciona índice parcial para consultas rápidas de cobranças pendentes e a
-- função SECURITY DEFINER credit_list_pending_payments(), permitindo que o
-- reconciliador interno consulte pagamentos pendentes sem sessão de tenant
-- (credit_payments tem FORCE RLS).

CREATE INDEX IF NOT EXISTS credit_payments_pending_gateway_idx
  ON credit_payments (gateway, created_at)
  WHERE status = 'pending';

CREATE OR REPLACE FUNCTION credit_list_pending_payments(
  p_gateway text,
  p_limit integer DEFAULT 50,
  p_max_age_hours integer DEFAULT 72
)
RETURNS TABLE (
  id uuid,
  org_id uuid,
  gateway_payment_id text,
  amount_cents integer,
  credits_granted integer,
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200);
  v_hours integer := LEAST(GREATEST(COALESCE(p_max_age_hours, 72), 1), 720);
BEGIN
  RETURN QUERY
  SELECT cp.id,
         cp.org_id,
         cp.gateway_payment_id,
         cp.amount_cents,
         cp.credits_granted,
         cp.created_at
    FROM credit_payments cp
   WHERE cp.gateway = p_gateway
     AND cp.status = 'pending'
     AND cp.created_at >= now() - make_interval(hours => v_hours)
   ORDER BY cp.created_at ASC
   LIMIT v_limit;
END;
$$;

COMMENT ON FUNCTION credit_list_pending_payments(text, integer, integer) IS
  'Lista pagamentos Pix pendentes recentes para reconciliação automática via gateway. SECURITY DEFINER: criar como superuser.';

DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['pf_app', 'rls'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION credit_list_pending_payments(text, integer, integer) TO %I', r);
    END IF;
  END LOOP;
END $$;
