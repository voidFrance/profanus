-- 0005 — autorização verificável (docs/PLANO-AUTORIZACAO.md, F1): prova de posse
-- com canal/evidência/IP/validade, carta de autorização por ativo e vínculo do run.
-- Aditiva e idempotente: pode correr numa base 0001–0004 e voltar a correr sem efeito.
-- RLS de authorizations fica em db/policies.sql (lista de tenant), como nas outras.

-- Prova de posse. verified_at continua sendo "quando provou"; a validade é explícita.
-- Linhas antigas (verified_at sem verification_expires_at) contam como posse NÃO
-- comprovada quando o portão está ligado: precisam reverificar.
ALTER TABLE assets ADD COLUMN IF NOT EXISTS verified_channel text;
ALTER TABLE assets ADD COLUMN IF NOT EXISTS verified_evidence jsonb;
ALTER TABLE assets ADD COLUMN IF NOT EXISTS verified_ip inet;
ALTER TABLE assets ADD COLUMN IF NOT EXISTS verification_expires_at timestamptz;

ALTER TABLE assets DROP CONSTRAINT IF EXISTS assets_verified_channel_check;
ALTER TABLE assets ADD CONSTRAINT assets_verified_channel_check
  CHECK (verified_channel IS NULL
         OR verified_channel IN ('dns_txt', 'well_known', 'meta', 'signed_email'));

-- Validade sem canal é prova sem origem: o banco recusa.
ALTER TABLE assets DROP CONSTRAINT IF EXISTS assets_verification_channel_required;
ALTER TABLE assets ADD CONSTRAINT assets_verification_channel_required
  CHECK (verification_expires_at IS NULL OR verified_channel IS NOT NULL);

-- Carta de autorização por ativo. Nunca se apaga: revoga-se (revoked_at).
CREATE TABLE IF NOT EXISTS authorizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES orgs (id) ON DELETE CASCADE,
  asset_id uuid NOT NULL REFERENCES assets (id) ON DELETE CASCADE,
  signed_by_name text NOT NULL,
  signed_by_role text NOT NULL,
  -- CPF ou CNPJ de quem assina (só dígitos)
  signed_by_doc text NOT NULL,
  signed_by_email citext NOT NULL,
  pdf_sha256 text NOT NULL,
  window_from timestamptz NOT NULL,
  window_to timestamptz NOT NULL,
  max_rps integer NOT NULL DEFAULT 5,
  methods text[] NOT NULL DEFAULT '{}',
  exclusions text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  CONSTRAINT authorizations_pdf_sha256_check CHECK (pdf_sha256 ~ '^[0-9a-f]{64}$'),
  CONSTRAINT authorizations_window_check CHECK (window_to > window_from),
  CONSTRAINT authorizations_max_rps_check CHECK (max_rps > 0),
  CONSTRAINT authorizations_signed_by_doc_check CHECK (signed_by_doc ~ '^[0-9]{11}$|^[0-9]{14}$')
);
CREATE INDEX IF NOT EXISTS authorizations_org_id_idx ON authorizations (org_id);
-- O portão procura "vigente para este ativo": asset + não revogada + janela.
CREATE INDEX IF NOT EXISTS authorizations_asset_window_idx
  ON authorizations (asset_id, window_to) WHERE revoked_at IS NULL;

-- Vínculo do run. Sem ON DELETE: NO ACTION é checado no fim do statement, então a
-- cascata asset → (runs, authorizations) passa; apagar só a autorização, não.
ALTER TABLE runs ADD COLUMN IF NOT EXISTS authorization_id uuid REFERENCES authorizations (id);
-- Preenchido em F3 (scope.json canônico); F1 só cria a coluna.
ALTER TABLE runs ADD COLUMN IF NOT EXISTS scope_sha256 text;
ALTER TABLE runs DROP CONSTRAINT IF EXISTS runs_scope_sha256_check;
ALTER TABLE runs ADD CONSTRAINT runs_scope_sha256_check
  CHECK (scope_sha256 IS NULL OR scope_sha256 ~ '^[0-9a-f]{64}$');
CREATE INDEX IF NOT EXISTS runs_authorization_id_idx ON runs (authorization_id);
