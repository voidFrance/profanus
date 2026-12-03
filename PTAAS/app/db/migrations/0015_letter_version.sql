-- 0015 — versão da carta de autorização usada em cada autorização.
-- content/legal/letter-map.json: termos 2026-12-02 e 2026-12-03 -> carta 2026-12-02.
-- Autorizações antigas (inclusive sem termos, pré-0009) usaram a carta 2026-12-02.
ALTER TABLE authorizations ADD COLUMN IF NOT EXISTS letter_version text;
UPDATE authorizations SET letter_version = '2026-12-02' WHERE letter_version IS NULL;
