-- 0016 — carteira com saldo 0 para toda org (sem crédito grátis implícito).
-- Sem linha em credit_transactions: saldo 0 não é movimento.
INSERT INTO credit_wallets (org_id, balance)
SELECT id, 0 FROM orgs
ON CONFLICT (org_id) DO NOTHING;
