-- 0022 — créditos avulsos (além dos planos mensais).
-- Adiciona `kind` em `credit_packages` ('plan' | 'pack') e reativa os pacotes
-- avulsos originais (0004_credits.sql: 1 crédito = R$ 1,00) ao lado dos planos
-- mensais definidos em 0019_abacatepay.sql.
-- Idempotente.

ALTER TABLE credit_packages
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'pack';

ALTER TABLE credit_packages DROP CONSTRAINT IF EXISTS credit_packages_kind_check;
ALTER TABLE credit_packages
  ADD CONSTRAINT credit_packages_kind_check CHECK (kind IN ('plan', 'pack'));

UPDATE credit_packages
   SET kind = 'plan'
 WHERE code IN ('essencial', 'continuo', 'operado');

INSERT INTO credit_packages (code, name, price_cents, credits, bonus_credits, active, sort, kind) VALUES
  ('p50',  '50 créditos avulsos',  5000,  50,  0,   true, 10, 'pack'),
  ('p200', '200 créditos avulsos', 20000, 200, 20,  true, 11, 'pack'),
  ('p500', '500 créditos avulsos', 50000, 500, 100, true, 12, 'pack')
ON CONFLICT (code) DO UPDATE
  SET name = EXCLUDED.name,
      price_cents = EXCLUDED.price_cents,
      credits = EXCLUDED.credits,
      bonus_credits = EXCLUDED.bonus_credits,
      active = EXCLUDED.active,
      sort = EXCLUDED.sort,
      kind = EXCLUDED.kind;
