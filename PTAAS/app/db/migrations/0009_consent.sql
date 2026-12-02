-- 0009: o aceite que faltava — versões dos Termos e da Privacidade, o aceite de
-- cada usuário e a declaração de poderes na autorização do alvo.
--
-- Aditiva e reexecutável. O texto vive em content/legal/<kind>-<versão>.md; o
-- body_sha256 semeado aqui é o sha256 desse arquivo. Editar o texto sem
-- publicar versão nova quebra tests/consent.test.ts e a página recusa servir.

CREATE TABLE IF NOT EXISTS terms_versions (
  version      text        NOT NULL,
  kind         text        NOT NULL CHECK (kind IN ('terms', 'privacy')),
  body_sha256  text        NOT NULL CHECK (body_sha256 ~ '^[0-9a-f]{64}$'),
  published_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (version, kind)
);

-- A chave do plano era só `version`, mas Termos e Privacidade nascem na mesma
-- data com o mesmo rótulo: a chave é o par.

CREATE TABLE IF NOT EXISTS consents (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  org_id      uuid        NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  kind        text        NOT NULL CHECK (kind IN ('terms', 'privacy')),
  version     text        NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  ip          inet,
  user_agent  text,
  UNIQUE (user_id, kind, version),
  FOREIGN KEY (version, kind) REFERENCES terms_versions (version, kind)
);

CREATE INDEX IF NOT EXISTS consents_org_id_idx ON consents (org_id);

ALTER TABLE authorizations
  ADD COLUMN IF NOT EXISTS terms_version   text,
  ADD COLUMN IF NOT EXISTS accepted_at     timestamptz,
  ADD COLUMN IF NOT EXISTS accepted_ip     inet,
  ADD COLUMN IF NOT EXISTS accepted_ua     text,
  ADD COLUMN IF NOT EXISTS declared_powers boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS notified_provider boolean NOT NULL DEFAULT false;

-- A declaração pelo console não pede CPF/CNPJ (decisão jurídica pendente): a
-- linha nova leva NULL em vez do '00000000000' do self-service. A CHECK de
-- 0005 continua valendo para quem informa o documento.
ALTER TABLE authorizations ALTER COLUMN signed_by_doc DROP NOT NULL;

-- Autorização declarada pelo console carrega o aceite inteiro, ou nada.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'authorizations_declared_check') THEN
    ALTER TABLE authorizations ADD CONSTRAINT authorizations_declared_check CHECK (
      terms_version IS NULL
      OR (declared_powers AND accepted_at IS NOT NULL)
    );
  END IF;
END $$;

INSERT INTO terms_versions (version, kind, body_sha256, published_at) VALUES
  ('2026-12-02', 'terms',   '225a59ac72955c5814fcfa1e2b32aac1832b24cea0ea39dcb0155aa845f6792f', '2026-12-02T00:00:00Z'),
  ('2026-12-02', 'privacy', '5208f1a50fac35653608443f6d340422aae1cc8143e8d7ea563d87a5cd7499e3', '2026-12-02T00:00:00Z')
ON CONFLICT (version, kind) DO NOTHING;

-- consents: isolamento por org, como as demais (db/policies.sql também a lista).
ALTER TABLE consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE consents FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS consents_tenant_isolation ON consents;
CREATE POLICY consents_tenant_isolation ON consents
  USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());

-- terms_versions é global e pública: sem RLS, só leitura para o app.
-- consents é só-acréscimo: o app insere e lê; apagar fica para o ON DELETE
-- CASCADE do usuário (o gatilho de FK roda como dono da tabela, não como o app).
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['pf_app', 'rls'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON terms_versions FROM %I', r);
      EXECUTE format('GRANT SELECT ON terms_versions TO %I', r);
      EXECUTE format('REVOKE ALL ON consents FROM %I', r);
      EXECUTE format('GRANT SELECT, INSERT ON consents TO %I', r);
    END IF;
  END LOOP;
END $$;
