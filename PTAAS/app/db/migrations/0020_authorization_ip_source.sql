-- 0020: registra a origem do IP no aceite de autorizacao ('header' | 'socket' | 'missing')
-- para distinguir ausencia real de IP de um null silencioso. Idempotente (psql e runner).

ALTER TABLE authorizations
  ADD COLUMN IF NOT EXISTS accepted_ip_source text NOT NULL DEFAULT 'missing';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'authorizations_accepted_ip_source_check'
  ) THEN
    ALTER TABLE authorizations
      ADD CONSTRAINT authorizations_accepted_ip_source_check
      CHECK (accepted_ip_source IN ('missing', 'header', 'socket'));
  END IF;
END $$;
