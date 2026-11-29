# W01 — Login, registo e guard de sessão

Lê `00-contrato.md`. Repo: `/home/teteu/profanus/PTAAS/app`.

## Problema
O console abre sem sessão (`/dashboard` devolve 200 a anónimo), o cabeçalho diz `ORG: ACME-CORP` fixo e não
existe ecrã de entrada. As rotas de auth (`/api/auth/login|register|logout|session`) já existem e funcionam —
falta a UI e o guard.

## Possui
`app/login/**`, `app/registro/**`, `app/(app)/layout.tsx`, `components/auth/**`.

## Entregas
1. `/login` — email + password, submit para `POST /api/auth/login` (JSON) e `router.replace(next ?? '/dashboard')`.
   Lê `app/api/auth/login/route.ts`, `lib/csrf.ts` e o registo para replicar **exatamente** o que a rota exige
   (origem/CSRF). Erros mapeados do envelope `{code,message}` para texto pt-BR seco.
2. `/registro` — email, password, nome da org; `POST /api/auth/register`; sucesso → `/dashboard`.
3. Guard: em `app/(app)/layout.tsx` (Server Component) `await getSession()`; sem sessão → `redirect('/login')`.
   Com sessão, passar `orgName`/`email` ao header em vez dos valores fixos e acrescentar `Sair`
   (`POST /api/auth/logout` → `/login`).
4. Forma: usar `Field`, `Button` de `components/ui/*`; foco visível; `aria-invalid`/`aria-describedby`;
   estado de loading; sem cor crua.
5. Ambos os ecrãs com a identidade obsidiana/ember (painel `surface-forged`), 390px sem overflow.

## Aceitação
- `curl -s -o /dev/null -w '%{http_code}' localhost:3000/dashboard` sem cookie → 307/302 para `/login`.
- Registo + login pelo browser deixa cookie `__Host-sess` e `/dashboard` 200 com o email da org no header.
- `npx tsc --noEmit` limpo; `node --test tests/security-auth.test.ts tests/csrf.test.ts` verde.

## Fora de âmbito
Recuperação de password, 2FA, OAuth, alterar `middleware.ts` (se precisares, pede no relatório).
