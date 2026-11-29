# Profanus PTaaS — stack decidida (28/11/2026)

Regra: **a segurança do sistema é do operador** (eu). O agy recebe só frontend e backend de aplicação.
O motor de testes (estágios E0–E5) é meu e vive em `engine/` (Python, no tisme).

## Frontend
- **Next.js 15 (App Router) + React 19 + TypeScript strict** — server components por omissão.
- **Tailwind v4** com tokens gerados de `design/tokens.json` (`@theme`) — zero cor hard-coded em componente.
- **Base UI** (`@base-ui/react`) para primitivas acessíveis; componentes copiados para `components/ui`, não biblioteca opaca.
- **Motion** só com `LazyMotion` + `domAnimation` (~15 kB gz). Nada de three.js/Lottie.
- Tipografia: `IBM Plex Mono` + `Geist` self-host (`next/font/local`), `size-adjust`/`ascent-override` para CLS 0.
- Identidade: dark, terminal, ASCII; acento lima `#D4FF00`; nada de gradiente roxo.

## Backend
- **Node runtime** (route handlers + server actions), **Postgres 16** com **RLS** por tenant (o isolamento é do banco, não do código).
- **Drizzle ORM** + migrações versionadas; toda query com `org_id` no predicado **e** na policy.
- **Auth própria**: Argon2id (`@node-rs/argon2`), sessão em tabela com token rotativo, cookie `__Host-sess`
  (httpOnly, Secure, SameSite=Lax), expiração absoluta (30 d) + ociosa (7 d), revogação por lista.
- **Zod** em todas as fronteiras (body, query, params, env). Nenhum `any` vindo de fora.
- **Rate limit** em Postgres (janela deslizante) por IP **e** por conta; `429` com `Retry-After`.
- **Audit log** append-only com cadeia de hash (`prev_hash`), por mutação de negócio.
- **CSRF**: server actions usam `Origin`/`Sec-Fetch-Site`; endpoints de escrita exigem token duplo.
- **CSP** por nonce (middleware), `Trusted Types` onde possível; HSTS, `no-referrer`.
- **Segredos**: AES-256-GCM (chave em env, `PROFANUS_KEY`), nunca em log; segredos do cliente só o worker decripta.
- **Motor ↔ app**: webhook interno assinado HMAC-SHA256 + timestamp (anti-replay 5 min).

## Contrato de dados (mínimo, para os agentes concordarem)
`orgs`, `users`, `sessions`, `assets` (com `verified_at`, `verify_token`), `plans`, `subscriptions`,
`runs` (estado, fases, contadores), `findings` (id, run_id, severidade, cwe[], cve[], endpoint, evidence_path,
confidence), `coverage`, `audit_log`, `rate_limits`. Todas com `org_id` exceto `plans`/`rate_limits`.
