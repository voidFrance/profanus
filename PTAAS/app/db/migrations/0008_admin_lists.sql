-- 0008: painel de admin, fatia 2 — lista de orgs e fila de runs.
--
-- Mesmo regime de 0007: SECURITY DEFINER, search_path fixo, criada por
-- superuser (no deploy: `docker exec -u postgres ... psql`). Criada por pf_app
-- ela devolveria lista vazia com cara de sucesso.
--
-- Cada linha leva só o que é da própria org: os agregados por org são
-- subconsultas correlacionadas por org_id, nunca um JOIN que possa misturar
-- linhas de duas orgs. A paginação é keyset; o cursor é o par (instante, id)
-- da última linha, em texto com microssegundos — um Date do JS truncaria para
-- milissegundos e repetiria a linha na página seguinte.

CREATE INDEX IF NOT EXISTS runs_queue_idx
  ON runs (started_at, id) WHERE state IN ('pending', 'running');

CREATE INDEX IF NOT EXISTS runs_org_started_idx ON runs (org_id, started_at DESC);

-- Orgs, das mais novas para as mais antigas. Cursor: (created_at, id) da
-- última linha da página anterior; NULL na primeira.
CREATE OR REPLACE FUNCTION admin_orgs(
  p_limit integer,
  p_before_created timestamptz DEFAULT NULL,
  p_before_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(jsonb_agg(row ORDER BY ord_created DESC, ord_id DESC), '[]'::jsonb)
    FROM (
      SELECT o.created_at AS ord_created,
             o.id AS ord_id,
             jsonb_build_object(
               'id', o.id,
               'name', o.name,
               'slug', o.slug,
               'balance', COALESCE((SELECT w.balance FROM credit_wallets w WHERE w.org_id = o.id), 0),
               'runs30d', (SELECT count(*)::int FROM runs r
                            WHERE r.org_id = o.id AND r.started_at > now() - interval '30 days'),
               'lastRun', (SELECT jsonb_build_object('at', to_jsonb(r.started_at), 'state', r.state)
                             FROM runs r WHERE r.org_id = o.id
                            ORDER BY r.started_at DESC, r.id DESC LIMIT 1),
               'createdAt', to_jsonb(o.created_at)
             ) AS row
        FROM orgs o
       WHERE p_before_created IS NULL
          OR (o.created_at, o.id) < (p_before_created, p_before_id)
       ORDER BY o.created_at DESC, o.id DESC
       LIMIT LEAST(GREATEST(p_limit, 1), 201)
    ) page;
$$;

COMMENT ON FUNCTION admin_orgs(integer, timestamptz, uuid) IS
  'Lista de orgs do painel. SECURITY DEFINER: criar como superuser, senão o RLS esconde saldo e runs.';

-- Fila: runs que ainda não terminaram, de quem espera há mais tempo para quem
-- acabou de entrar. p_org_id restringe a uma org; NULL = todas.
CREATE OR REPLACE FUNCTION admin_runs(
  p_limit integer,
  p_org_id uuid DEFAULT NULL,
  p_after_started timestamptz DEFAULT NULL,
  p_after_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(jsonb_agg(row ORDER BY ord_started, ord_id), '[]'::jsonb)
    FROM (
      SELECT r.started_at AS ord_started,
             r.id AS ord_id,
             jsonb_build_object(
               'id', r.id,
               'orgId', r.org_id,
               'orgName', o.name,
               'assetId', r.asset_id,
               'target', a.value,
               'state', r.state,
               'profile', r.profile,
               'startedAt', to_jsonb(r.started_at),
               'ageSeconds', GREATEST(EXTRACT(EPOCH FROM now() - r.started_at)::int, 0),
               'authorizationId', r.authorization_id
             ) AS row
        FROM runs r
        JOIN orgs o ON o.id = r.org_id
        JOIN assets a ON a.id = r.asset_id AND a.org_id = r.org_id
       WHERE r.state IN ('pending', 'running')
         AND (p_org_id IS NULL OR r.org_id = p_org_id)
         AND (p_after_started IS NULL OR (r.started_at, r.id) > (p_after_started, p_after_id))
       ORDER BY r.started_at, r.id
       LIMIT LEAST(GREATEST(p_limit, 1), 201)
    ) page;
$$;

COMMENT ON FUNCTION admin_runs(integer, uuid, timestamptz, uuid) IS
  'Fila de runs do painel. SECURITY DEFINER: criar como superuser, senão o RLS esconde tudo.';

-- O default do Postgres é EXECUTE para PUBLIC. Uma função SECURITY DEFINER
-- aberta a PUBLIC é uma porta cross-org para QUALQUER role que conecte ao
-- banco — inclusive um role de leitura criado amanhã. A fronteira é a rota,
-- mas a função não precisa ser pública. O role do app muda por ambiente
-- (pf_app em produção, rls no banco de teste), daí o GRANT condicional.
REVOKE ALL ON FUNCTION admin_overview() FROM PUBLIC;
REVOKE ALL ON FUNCTION admin_orgs(integer, timestamptz, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION admin_runs(integer, uuid, timestamptz, uuid) FROM PUBLIC;

DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['pf_app', 'rls'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION admin_overview() TO %I', r);
      EXECUTE format('GRANT EXECUTE ON FUNCTION admin_orgs(integer, timestamptz, uuid) TO %I', r);
      EXECUTE format('GRANT EXECUTE ON FUNCTION admin_runs(integer, uuid, timestamptz, uuid) TO %I', r);
    END IF;
  END LOOP;
END $$;
