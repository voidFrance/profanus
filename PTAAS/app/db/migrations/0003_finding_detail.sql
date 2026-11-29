-- 0003 — detalhe do achado: descrição, impacto, correção e prova request/response.
-- Idempotente: pode correr em cima de uma base já com 0001/0002 (e voltar a correr sem efeito).
-- RLS fica como está (é por tabela, em db/policies.sql).

ALTER TABLE findings
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS impact text,
  ADD COLUMN IF NOT EXISTS remediation text,
  ADD COLUMN IF NOT EXISTS detail jsonb NOT NULL DEFAULT '{}'::jsonb;
