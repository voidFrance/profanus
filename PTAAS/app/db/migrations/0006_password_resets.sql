-- 0006: redefinição de senha por e-mail.
--
-- Tabela GLOBAL por desenho, como sessions: o pedido de redefinição chega sem
-- sessão e sem org, então a linha não pode depender de app.org_id. Por isso
-- não entra no laço de RLS de policies.sql (que percorre as tabelas com org_id).
--
-- O token é guardado em sha256; o valor em claro só existe no link enviado por
-- e-mail. Uso único (`used_at`) e validade curta (`expires_at`).

create table if not exists password_resets (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references users (id) on delete cascade,
  token_hash    bytea not null,
  expires_at    timestamptz not null,
  used_at       timestamptz,
  requested_ip  text,
  created_at    timestamptz not null default now()
);

-- um token, uma linha: o índice único também serve de trava contra corrida.
create unique index if not exists password_resets_token on password_resets (token_hash);
create index if not exists password_resets_user on password_resets (user_id);

-- limpeza barata: quem expirou há mais de um dia não interessa a ninguém.
-- (Não é feito por cron: um delete no pedido seguinte basta.)
