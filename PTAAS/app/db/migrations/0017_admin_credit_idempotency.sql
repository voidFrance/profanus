-- 0017 — idempotência dos ajustes administrativos de crédito.
-- O ajuste é uma linha de credit_transactions (kind = 'adjustment', lib/admin.ts adjustCredits);
-- não há tabela própria. A chave é a Idempotency-Key do pedido, única por org.
ALTER TABLE credit_transactions ADD COLUMN IF NOT EXISTS idempotency_key text;
CREATE UNIQUE INDEX IF NOT EXISTS credit_tx_org_idempotency_key_idx
  ON credit_transactions (org_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
