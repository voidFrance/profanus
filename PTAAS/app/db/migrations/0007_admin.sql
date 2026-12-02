-- 0007: painel de admin — papel global e a porta cross-org.
--
-- O RLS FORCE prende cada leitura a app_org_id(): até o dono da tabela é
-- filtrado. Para o operador ver o sistema inteiro existe UMA porta nomeada,
-- admin_overview(), SECURITY DEFINER. Ela tem de ser criada por um role que
-- bypassa o RLS (o superuser do container, no deploy); criada por pf_app ela
-- devolveria a org dele e só — o mesmo silêncio do RLS, com cara de sucesso.
--
-- users.is_admin é o único bit de papel global. Não há tabela de admins: o
-- papel é do usuário, e a sessão já carrega o usuário.

ALTER TABLE users ADD COLUMN IF NOT EXISTS is_admin boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN users.is_admin IS
  'Operador do sistema: lê admin_overview() e concede/estorna crédito. Não é papel de org.';

CREATE OR REPLACE FUNCTION admin_overview()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'generatedAt', to_jsonb(now()),
    'orgs', (SELECT count(*) FROM orgs),
    'users', (SELECT count(*) FROM users),
    'runsByState', COALESCE((
      SELECT jsonb_object_agg(state, n)
        FROM (SELECT state, count(*)::int AS n FROM runs GROUP BY state) s
    ), '{}'::jsonb),
    'runs24h', (SELECT count(*) FROM runs WHERE started_at > now() - interval '24 hours'),
    'oldestPendingSeconds', (
      SELECT COALESCE(EXTRACT(EPOCH FROM now() - min(started_at))::int, 0)
        FROM runs WHERE state = 'pending'),
    'creditsSettled24h', (
      SELECT COALESCE(-sum(delta), 0)::int FROM credit_transactions
       WHERE kind = 'settlement' AND created_at > now() - interval '24 hours')
  );
$$;

COMMENT ON FUNCTION admin_overview() IS
  'Agregado cross-org para o painel. SECURITY DEFINER: criar como superuser, senão o RLS esconde tudo.';
