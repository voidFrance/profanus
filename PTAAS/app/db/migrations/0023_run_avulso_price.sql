-- 0023 — avulso sobe de 1 para 50. Cadastro não dá crédito; o pacote p50 paga uma rodada.
UPDATE credit_costs
SET credits = 50,
    note = 'teste avulso, uma rodada, um pacote de 50'
WHERE key = 'run.avulso';
