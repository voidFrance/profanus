-- 0004 — créditos: carteira, ledger, reservas (consumo idempotente), pacotes,
-- custos e pagamentos.
-- Pivot de produto aprovado pelo dono (29/11/2026): o sistema funciona por créditos.
-- Idempotente: pode correr numa base 0001–0003 e voltar a correr sem efeito.
-- RLS das tabelas de tenant fica em db/policies.sql (lista credit_*), como nas outras.

CREATE TABLE IF NOT EXISTS credit_wallets (
  org_id uuid PRIMARY KEY REFERENCES orgs (id) ON DELETE CASCADE,
  balance integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS credit_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES orgs (id) ON DELETE CASCADE,
  -- purchase | bonus | reservation | settlement | refund | adjustment
  kind text NOT NULL,
  delta integer NOT NULL,
  balance_after integer NOT NULL,
  reference text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS credit_tx_org_created_idx
  ON credit_transactions (org_id, created_at);

-- UNIQUE(run_id): um run debita no máximo uma vez — retry do POST ou corrida de
-- callbacks não duplicam o débito.
CREATE TABLE IF NOT EXISTS credit_reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES orgs (id) ON DELETE CASCADE,
  run_id uuid NOT NULL REFERENCES runs (id) ON DELETE CASCADE,
  amount integer NOT NULL,
  -- reserved | settled | refunded
  state text NOT NULL DEFAULT 'reserved',
  created_at timestamptz NOT NULL DEFAULT now(),
  settled_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS credit_reservations_run_id_idx
  ON credit_reservations (run_id);
CREATE INDEX IF NOT EXISTS credit_reservations_org_state_idx
  ON credit_reservations (org_id, state);

-- Pacotes à venda (global por desenho, como plans). 1 crédito = R$ 1.
CREATE TABLE IF NOT EXISTS credit_packages (
  code text PRIMARY KEY,
  name text NOT NULL,
  price_cents integer NOT NULL,
  credits integer NOT NULL,
  bonus_credits integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  sort integer NOT NULL DEFAULT 0
);

-- Custo por ação — config viva: muda sem deploy.
CREATE TABLE IF NOT EXISTS credit_costs (
  key text PRIMARY KEY,
  credits integer NOT NULL,
  note text
);

CREATE TABLE IF NOT EXISTS credit_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES orgs (id) ON DELETE CASCADE,
  -- mercadopago | stripe
  gateway text NOT NULL,
  gateway_payment_id text NOT NULL,
  package_code text REFERENCES credit_packages (code),
  amount_cents integer NOT NULL,
  credits_granted integer NOT NULL,
  -- pending | approved | failed | refunded
  status text NOT NULL DEFAULT 'pending',
  raw jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  confirmed_at timestamptz
);
-- UNIQUE: reentrega do webhook do gateway credita uma vez só.
CREATE UNIQUE INDEX IF NOT EXISTS credit_payments_gateway_id_idx
  ON credit_payments (gateway, gateway_payment_id);
CREATE INDEX IF NOT EXISTS credit_payments_org_created_idx
  ON credit_payments (org_id, created_at);

-- Preços aprovados pelo dono (29/11/2026): quick 5 / standard 15 / deep 40;
-- etapas opt-in do motor: +5 browser (E3c), +8 explorador LLM (E3e).
INSERT INTO credit_costs (key, credits, note) VALUES
  ('run.quick', 5, 'scan E0-E5, perfil quick'),
  ('run.standard', 15, 'scan E0-E5, perfil standard'),
  ('run.deep', 40, 'scan E0-E5, perfil deep'),
  ('stage.browser', 5, 'etapa opt-in E3c (Chromium headless)'),
  ('stage.llm', 8, 'etapa opt-in E3e (explorador LLM)')
ON CONFLICT (key) DO UPDATE
  SET credits = EXCLUDED.credits, note = EXCLUDED.note;

INSERT INTO credit_packages (code, name, price_cents, credits, bonus_credits, sort) VALUES
  ('p50', '50 creditos', 5000, 50, 0, 1),
  ('p200', '200 creditos (+10%)', 20000, 200, 20, 2),
  ('p500', '500 creditos (+20%)', 50000, 500, 100, 3)
ON CONFLICT (code) DO UPDATE
  SET name = EXCLUDED.name,
      price_cents = EXCLUDED.price_cents,
      credits = EXCLUDED.credits,
      bonus_credits = EXCLUDED.bonus_credits,
      sort = EXCLUDED.sort;

-- Perfil do motor (achado do Puma): coluna para o claim passar --profile e
-- CHECK para valor inválido não entrar na fila (recusa na entrada, não run error).
ALTER TABLE runs ADD COLUMN IF NOT EXISTS profile text NOT NULL DEFAULT 'standard';
ALTER TABLE runs DROP CONSTRAINT IF EXISTS runs_profile_check;
ALTER TABLE runs ADD CONSTRAINT runs_profile_check
  CHECK (profile IN ('quick', 'standard', 'deep'));

-- Fechamento do consumo por run — o ÚNICO caminho de settle/refund. A rota do
-- callback e a recuperação de runs órfãos do worker chamam esta função; não há
-- segunda implementação. p_outcome: 'done' fecha a reserva (o débito fica);
-- 'error' devolve os créditos. p_org_id: a rota de tenant passa o org (prova de
-- posse além do RLS); o worker bypass passa NULL. Idempotente: reserva que já
-- fechou devolve 0 e não toca no saldo.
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
  v_balance integer;
BEGIN
  IF p_outcome NOT IN ('done', 'error') THEN
    RAISE EXCEPTION 'credit_close_run: outcome invalido: %', p_outcome;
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
