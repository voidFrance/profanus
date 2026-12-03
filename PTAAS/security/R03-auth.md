# R03 — Autenticação e sessão (auditada, corrigida, provada)

28/11/2026 · repo `/home/teteu/profanus/PTAAS/app` · testes: `node --test tests/security-auth.test.ts` → **8/8 verdes**.

## O que estava certo (e ficou provado)

| Controlo | Estado | Prova |
|---|---|---|
| Argon2id m=19456, t=2, p=1 | ✅ | prefixo `$argon2id$v=19$m=19456,t=2,p=1$`; hash real mede **24,5 ms** (spec 30–120 ms: abaixo, mas dentro do mínimo OWASP para este m) |
| Token de sessão com 256 bits | ✅ | 1 000 tokens, 0 colisões, base64url ≥ 43 chars |
| Guardado só como sha256 (32 B) | ✅ | `hashSessionToken` determinística, Buffer de 32 bytes |
| Cookie `__Host-sess` | ✅ | httpOnly, secure, sameSite=lax, path=/, **sem domain** |
| Revogação / inatividade / absoluto | ✅ | `isSessionValid` reprova os três casos |
| Rotação no login + revogação no logout | ✅ (código) | `rotateSession` revoga o token anterior na mesma transação; logout atualiza `revoked_at` |
| Timing igual em e-mail inexistente | ✅ | hash falso corre o KDF: real 14–31 ms vs falso 15–28 ms (Δ < 60 ms no teste) |
| Hash nunca no JSON | ✅ | varredura com chavetas equilibradas em todas as respostas de `app/api/auth` |

## O que estava errado — e o que fiz

1. **O IP do rate limit era falsificável.** `getClientIp` usava `x-real-ip` e o **primeiro** salto de
   `X-Forwarded-For` — ambos escritos pelo cliente. Rodar o cabeçalho em cada pedido furava o limite de
   login/força bruta sem tocar no servidor.
   → novo `resolveClientIp()` em `lib/auth.ts`: `x-real-ip` do proxy manda; senão o **último** salto de
   XFF (o que o nosso proxy acrescentou). Usado no login, no registo e no `ip` da sessão.
   *Requisito de deploy:* o proxy tem de fazer `header_up X-Real-IP {remote_host}` (Caddy).
2. **Login sem proteção CSRF.** Um site terceiro podia autenticar a vítima na conta do atacante
   (login CSRF) e passá-la a ver dados alheios.
   → `assertSameOrigin` no login e no registo, só quando `Origin`/`Sec-Fetch-Site` estão presentes
   (clientes sem cabeçalhos continuam a funcionar; browsers ficam cobertos).
3. **Registo sem limite nenhum.** Cada registo custa ~25 ms de Argon2 + 3 escritas na BD: criação de
   contas em massa e DoS de CPU barato.
   → `limit('register:ip:<ip>', 10, 3600)` antes do hash, com `429` + `Retry-After`.
4. **`last_seen` escrevia na BD em cada pedido autenticado.** Amplificação de escrita: 1 pedido = 1 UPDATE,
   o que transforma qualquer flood num ataque à base de dados.
   → `SESSION_TOUCH_MS = 60 s`: só toca se estiver mais velho (provado por teste com dependências falsas).
5. **Respostas de sessão podiam ser cacheadas.** `/api/auth/session` é GET → `Cache-Control: no-store`
   + `dynamic = 'force-dynamic'`. Também no login e no registo.

## O que ficou por provar (precisa de Postgres)

- Rotação e revogação **em BD**, e o `Set-Cookie` real de uma resposta viva (aqui só se prova o objeto de opções).
- Enumeração por **tempo** e por **status** de ponta a ponta (o teste mede o KDF, não a rota).
- Contagem real do limite por IP/e-mail (o `limit()` cai em memória sem `DATABASE_URL`).
- Revogação de todas as sessões ao mudar a password (não existe ainda — **lacuna**).

## Lacunas que ainda ficam (para as rondas seguintes)

1. **Sem limite de sessões por utilizador** — N logins criam N linhas; um bot pode inflar a tabela.
2. **Registo não revela mais contas** — 202 uniforme para e-mail novo/existente; a conta
   nasce só após confirmação do e-mail e a senha é definida nesse fluxo (sem pre-hijacking).
3. **Sem verificação de password comprometida (HIBP/k-anonymity)** e sem bloqueio por password repetida.
4. **Sem MFA/TOTP** — e sem step-up para ações destrutivas (apagar org, rodar chaves).
5. **Sessão não está ligada ao IP/UA** para deteção de roubo de cookie (só regista).
6. O `DUMMY_ARGON2_HASH` do login está escrito à mão: um valor gerado no build é menos frágil.

## Números

Argon2 24,5 ms/hash · token 32 B / 43 chars · sha256 32 B · idle 7 d · absoluto 30 d ·
touch ≤ 1/min · login 20/IP/15 min e 10/e-mail/15 min · registo 10/IP/h · 8 testes, 0 falhas · `tsc` limpo.
