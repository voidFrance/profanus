# Ronda 05 — injeção e validação de entrada

Data: 28/11/2026. Repo: `/home/teteu/profanus/PTAAS/app`.
Fecho do achado da R01: **nenhuma rota limitava o corpo**, e `request.json()` / `request.text()` liam para memória sem cap.

## 1. O que passou a existir — `lib/limits.ts`

- `readText(req, maxBytes)`: verifica `Content-Length` **antes** de ler e, sem ele, corta no streaming (`ReadableStream` + contagem de bytes).
- `readJsonText(req, maxBytes)`: exige `application/json` (aceita `+json`); texto inválido em UTF-8 → 400.
- `readJson(req, maxBytes)`: `JSON.parse` + guardas de forma (profundidade ≤ 8, ≤ 1000 chaves), verificadas com pilha explícita (sem recursão).
- `checkJsonShape(valor)`: exportado e aplicado também em `parseJsonText` (validate.ts), para que **todas** as rotas com zod o tenham.
- `safeName(raw)`: basename + allowlist `[A-Za-z0-9._-]` — nenhum nome vindo do cliente sai do workdir.
- `bodyErrorResponse(err)` → 413 / 415 / 400 com `{field, message}` e `Cache-Control: no-store`.

Cap por rota: **auth 8 KiB**, **assets 16 KiB**, **run-callback 4 MiB**, omissão 64 KiB.

## 2. Rotas: antes e depois

| rota | antes | depois |
|---|---|---|
| `POST /api/auth/register` | `request.json()` sem cap | `readJson(req, 8 KiB)` |
| `POST /api/auth/login` | `parseBody` (`req.text()` sem cap) | `parseBodyLimited(..., 8 KiB)` |
| `POST /api/assets` | `parseBody` sem cap | `parseBodyLimited(..., 16 KiB)` |
| `POST /api/internal/run-callback` | `request.text()` **antes** do HMAC | `readText(req, 4 MiB)` antes do HMAC, 413 no `bodyErrorResponse` |
| `GET /api/assets` | sem corpo | sem corpo (schema não aplicável) |
| `GET /api/auth/session`, `POST /api/auth/logout` | sem corpo | sem corpo |
| `POST /api/assets/[id]/verify` | sem corpo, `parseParams` | inalterado |

Nenhuma rota ficou sem schema zod: as 4 com corpo usam zod (`registerSchema`, `loginSchema`, `createAssetSchema`, `runCallbackSchema`).

## 3. Exploits provados (curl, dev server :3100)

```text
register 5 MB      -> 413 {"field":"body","message":"Payload too large"}   (bytes_up 5 000 068)
run-callback 10 MB -> 413 {"field":"body","message":"Payload too large"}   (antes de qualquer HMAC)
login text/plain   -> 415 {"field":"content-type","message":"Expected application/json"}
login aninhado 20x -> 400 {"field":"body","message":"JSON nested too deeply"}
```

Antes, os dois primeiros entravam inteiros em memória (o `request.json()` do undici/Next não tem cap próprio) e o `run-callback` só depois é que descobria o tamanho.

## 4. Auditoria (o que estava bem e ficou registado)

- **SQL**: todas as chamadas com a tag `sql` são **parametrizadas** (`set_config('app.org_id', ${orgId}, true)`, `pg_advisory_xact_lock(hashtext(${orgId}))`, inserções do callback). Nenhuma concatenação de input do cliente; nenhum `db.execute` com string montada.
- **Caminhos**: no app não há `path.join` com input do cliente. No motor (Python), os nomes de evidência derivam de host/URL — cobertos por `safeName` no lado do app; a mesma regra deve ser aplicada em `ctx.evidence_path` numa próxima ronda.
- **CRLF**: os cookies passam pela API `cookies.set` do Next (codifica valores); não há `Location` montado com input → sem injeção de cabeçalho atual (prova indireta: nenhum `setHeader`/`Location` no código).
- **Mass assignment**: nenhum `.values(...spread)` nem `.set(...spread)`; todos os inserts enumeram campos.
- **Unicode**: e-mail passa a ser `trim → lowercase → normalize('NFC')` no **registo e no login** (antes: registo fazia lowercase, login não normalizava → duas identidades lógicas para o mesmo e-mail em NFD).

## 5. Testes

`tests/validation.test.ts` (node --test): **8/8 verdes** — Content-Length, corte no streaming, 415, profundidade, chaves, JSON válido, 413/400, e traversal em `safeName` (`../../etc/passwd` → `passwd`, `..` → `item`, sem `/`).
`npx tsc --noEmit` limpo.

## 6. Fica para as próximas rondas

- Limite de corpo também no **proxy** (Caddy/nginx `client_max_body_size`) — defesa em profundidade (R08).
- `ctx.evidence_path` no motor Python com a mesma allowlist.
- Valor máximo de `Cookie` em pedido (cabeçalhos gigantes) e nº de cabeçalhos → R06.
- `softwareVersion`/`X-RateLimit-*` coerentes com os limites por rota (R06).
