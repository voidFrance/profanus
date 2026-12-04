-- Privacidade 2026-12-03: mesma substância de 2026-12-02, sem o aviso de minuta.
-- Nova versão exige novo aceite (lib/consent.ts lê a linha mais recente por kind).
INSERT INTO terms_versions (version, kind, body_sha256, published_at) VALUES
  ('2026-12-03', 'privacy', 'ff85c5c083dbc4576d7aa278eea25d82975d44686484b6924c6cb23306ec8bb7', '2026-12-03T00:00:00Z')
ON CONFLICT (version, kind) DO NOTHING;
