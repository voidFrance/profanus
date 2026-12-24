-- 0022 — perfil avulso: uma rodada, 1 crédito, abaixo do quick (5).
-- Não edita 0004. O check antigo recusava qualquer perfil novo na entrada.

ALTER TABLE runs DROP CONSTRAINT IF EXISTS runs_profile_check;
ALTER TABLE runs ADD CONSTRAINT runs_profile_check
  CHECK (profile IN ('quick', 'standard', 'deep', 'avulso'));

ALTER TABLE run_requests DROP CONSTRAINT IF EXISTS run_requests_profile_check;
ALTER TABLE run_requests ADD CONSTRAINT run_requests_profile_check
  CHECK (profile IN ('quick', 'standard', 'deep', 'avulso'));

INSERT INTO credit_costs (key, credits, note) VALUES
  ('run.avulso', 1, 'teste avulso, uma rodada, só o que o motor prova')
ON CONFLICT (key) DO UPDATE
  SET credits = EXCLUDED.credits, note = EXCLUDED.note;
