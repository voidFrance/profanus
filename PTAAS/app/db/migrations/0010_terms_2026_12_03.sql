-- Termos 2026-12-03: mesma substância de 2026-12-02, redação revisada.
-- Nova versão exige novo aceite (lib/consent.ts lê a linha mais recente).
INSERT INTO terms_versions (version, kind, body_sha256, published_at) VALUES
  ('2026-12-03', 'terms', 'b0d27822f8ed637aa60af41a0fe21d22fde3508ec6f5eb5ee81f708599388077', '2026-12-03T00:00:00Z')
ON CONFLICT (version, kind) DO NOTHING;
