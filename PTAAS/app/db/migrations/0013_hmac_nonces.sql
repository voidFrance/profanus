-- 0013 — nonces do HMAC interno (worker -> app, operador -> app).
-- Global por desenho, como terms_versions: o callback chega sem sessão e sem org,
-- então sem RLS. Escrito na MESMA transação do efeito do callback; mesmo nonce com
-- o mesmo body_sha256 = reenvio idempotente, com outro body = conflito.
-- Limpeza (> 7 dias) fica a cargo de worker/recover.mjs.

CREATE TABLE IF NOT EXISTS hmac_nonces (
  nonce       text PRIMARY KEY,
  route       text NOT NULL,
  body_sha256 text NOT NULL,
  status      integer,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS hmac_nonces_created_at_idx ON hmac_nonces (created_at);

DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['pf_app', 'rls'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON hmac_nonces TO %I', r);
    END IF;
  END LOOP;
END $$;
