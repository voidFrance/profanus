-- Grants do container de dev (profanus-pg): role `rls` é LOGIN NOBYPASSRLS e NÃO
-- é dono das tabelas — sem isto a app, o seed-demo e os testes falham com
-- permission denied. Correr como `profanus` (superuser/dono das tabelas), depois
-- das migrações. Idempotente; os default privileges cobrem as tabelas que o
-- drizzle push criar no futuro.
GRANT USAGE ON SCHEMA public TO rls;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO rls;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO rls;

-- Preserva privilégios mínimos em tabelas imutáveis/append-only/públicas.
DO $$
BEGIN
  IF to_regclass('public.reports') IS NOT NULL THEN
    REVOKE UPDATE, DELETE ON reports FROM rls;
  END IF;
  IF to_regclass('public.consents') IS NOT NULL THEN
    REVOKE UPDATE, DELETE ON consents FROM rls;
  END IF;
  IF to_regclass('public.credit_transactions') IS NOT NULL THEN
    REVOKE UPDATE, DELETE ON credit_transactions FROM rls;
  END IF;
  IF to_regclass('public.terms_versions') IS NOT NULL THEN
    REVOKE INSERT, UPDATE, DELETE ON terms_versions FROM rls;
  END IF;
END $$;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO rls;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO rls;
