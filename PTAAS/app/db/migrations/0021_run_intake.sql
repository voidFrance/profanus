-- 0021 — intake do dono: o JSON que o motor já lê em --accounts.
-- Não entra no scope.json. Senha fica aqui e sai redigida na evidência.
ALTER TABLE run_requests
  ADD COLUMN IF NOT EXISTS intake jsonb;

ALTER TABLE runs
  ADD COLUMN IF NOT EXISTS intake jsonb;

ALTER TABLE run_requests DROP CONSTRAINT IF EXISTS run_requests_intake_size;
ALTER TABLE run_requests
  ADD CONSTRAINT run_requests_intake_size
  CHECK (intake IS NULL OR octet_length(intake::text) <= 32768);

ALTER TABLE runs DROP CONSTRAINT IF EXISTS runs_intake_size;
ALTER TABLE runs
  ADD CONSTRAINT runs_intake_size
  CHECK (intake IS NULL OR octet_length(intake::text) <= 32768);
