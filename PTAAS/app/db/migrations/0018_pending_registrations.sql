-- 0018: cadastro em duas etapas — a conta só existe depois da confirmação do e-mail.
--
-- Antes, o INSERT em users decidia a resposta: 201 para e-mail novo, 409 para
-- e-mail existente. Isso transformava o cadastro num oráculo de contas (CWE-204).
-- Agora o pedido vira uma linha pendente e a resposta é sempre 202; a org, o
-- usuário, a carteira e os consentimentos só são criados quando o link do
-- e-mail é aberto. Assim, conhecer um e-mail não permite criar uma conta em
-- nome do dono nem distinguir a resposta de um cadastro novo.
--
-- Tabela GLOBAL por desenho, como password_resets: o pedido chega sem sessão e
-- sem org, então não entra no laço de RLS de policies.sql. O token em claro só
-- existe no link; no banco fica o sha256. Uso único e validade curta.

create table if not exists pending_registrations (
  id              uuid primary key default gen_random_uuid(),
  email           citext not null,
  org_name        text not null,
  accepted_terms  text not null,
  accepted_privacy text not null,
  token_hash      bytea not null,
  expires_at      timestamptz not null,
  used_at         timestamptz,
  requested_ip    text,
  user_agent      text,
  created_at      timestamptz not null default now()
);

create unique index if not exists pending_registrations_token
  on pending_registrations (token_hash);

-- Um pedido ativo por e-mail. Reenviar o link invalida o anterior antes do INSERT.
create unique index if not exists pending_registrations_active_email
  on pending_registrations (email) where used_at is null;

create index if not exists pending_registrations_expiry
  on pending_registrations (expires_at) where used_at is null;