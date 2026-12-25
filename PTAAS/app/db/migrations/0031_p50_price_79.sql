-- 0031 — ajusta o preço do pacote Teste avulso (p50) de R$ 50,00 para R$ 79,00
-- mantendo 50 créditos (1 run avulso), para ancorar o plano Essencial (R$ 99,00).

UPDATE credit_packages
   SET price_cents = 7900
 WHERE code = 'p50';
