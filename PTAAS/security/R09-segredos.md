# Ronda 09 — segredos, criptografia, dependências e cadeia de abastecimento

28/11/2026. Repo: /home/teteu/profanus/PTAAS/app.

## 1. Cifra autenticada — `lib/crypto.ts` (novo)

AES-256-GCM, nonce de 12 B aleatório por operação, tag de 16 B, AAD = `profanus:v1:<orgId>:<field>`,
formato guardado `v1.<base64(nonce|ct|tag)>`. Chave atual + `PROFANUS_KEY_PREVIOUS` para rotação
(decifra com a atual, cai na anterior). Aceita chave em hex (64) ou base64 (44); recusa o resto alto.

Provas (`tests/crypto.test.ts`, 6/6 verdes):

| prova | resultado |
|---|---|
| 200 cifragens | 200 nonces distintos, 200 decifragens iguais |
| 1 bit alterado no ciphertext | `DecryptError` |
| chave errada | `DecryptError` |
| AAD de outra org / de outro campo | `DecryptError` (não dá para mover o segredo de sítio) |
| rotação (antiga em `previous`) | decifra o antigo e o novo; sem `previous`, falha |
| `keyringFromEnv` | hex e base64 ok; curta, vazia e `previous` inválida falham |

## 2. HMAC — janela, comparação e replay

`lib/hmac.ts` já tinha: `timingSafeEqual`, janela ±300 s, `sha256=<hex>` opcional, e o ts usado como
nonce em `rate_limits` (TTL 601 s, 1 uso por ts).

Provas: `tests/hmac.test.ts` **5/5 com Postgres real** (`DATABASE_URL=…:5433`), incluindo o caso
"replay persistente" que antes era saltado; e 4/4 em memória sem BD. Um ts repetido devolve `replay`.
GC: prune no Postgres (`pruned AS …`) e teto de 5000 chaves no store em memória (ronda 06).

## 3. Cadeia de auditoria — JSON canónico

`lib/audit.ts` já usa `canonicalJson` com chaves ordenadas recursivamente (e não `JSON.stringify`).
Prova nova (`tests/audit-canonical.test.ts`, 3/3): dois payloads com ordem de chaves diferente dão o
mesmo hash, e `JSON.stringify` simples dá hashes diferentes (a razão de existir a função); um byte
diferente no payload quebra a cadeia.

## 4. Cadeia de abastecimento

| | antes | depois |
|---|---|---|
| `npm audit` total | 7 | **4** |
| high | **2** (`drizzle-orm`, `postcss`) | **0** |
| moderate | 5 | 4 (todos dev: `esbuild`, `drizzle-kit`, `@esbuild-kit/*`) |
| critical | 0 | 0 |

- `drizzle-orm` 0.44.x → **0.45.4** (fecha CVE-2026-39356, identificadores SQL mal escapados).
- `postcss` high vinha da cópia aninhada do `next` (8.4.31, faixa vulnerável ≤ 8.5.22):
  `overrides.postcss = 8.5.34` e agora `npm ls postcss` mostra uma só versão deduplicada.
- `.npmrc`: `ignore-scripts=true` (mata `postinstall` de dependência maliciosa), `save-exact=true`,
  `audit-level=moderate`.
- O que resta é só de desenvolvimento (esbuild/drizzle-kit); o "fix" do npm para isso é um downgrade
  semver-major do drizzle-kit, que não vale o risco. `next` moderado vinha do mesmo postcss e caiu com ele.

## 5. O que ainda está em texto simples (e onde)

1. **Credenciais de cliente** (as que o motor usa para IDOR/BOLA): não há tabela nem coluna; a
   `lib/crypto.ts` existe mas ninguém a chama ainda. Falta `client_secrets(id, org_id, asset_id, field,
   ciphertext)` com `aadFor(org_id, field)` e chave só no worker.
2. **`PROFANUS_KEY`** só existe no `.env.example`; falta no `.env` real, permissões 600 e um runbook de
   rotação (pôr a atual em `PROFANUS_KEY_PREVIOUS`, gerar nova, recifrar por lotes).
3. **Sessões**: sem binding a IP/UA, sem limite de sessões por utilizador, sem step-up/MFA.
4. **Lado Python** (motor): o `PROFANUS_HMAC` é lido do ambiente em claro; a evidência em `ev/` não é
   cifrada em repouso.

## 6. Efeito colateral corrigido

`lib/validate.ts` importava `./limits` sem extensão — o Node ESM rebentava e arrastava o
`tests/csrf.test.ts` inteiro. Corrigido para `./limits.ts`; a suite subiu de 66 para 66/79 com 2 falhas
restantes que **não são desta ronda**: `limitIpAndUser … Retry-After` (ronda 06) e
`middleware sets per-request nonce CSP` (ronda 07, ficheiro em edição).

`npx tsc --noEmit` limpo.
