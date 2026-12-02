# Painel de admin — briefing de implementação

Para quem constrói a tela (Antigravity). O backend desta fatia **já existe**: você
não cria endpoint, não cria schema e não calcula saldo. Consome o contrato abaixo.

## O que é

O app do cliente fala de alvos e achados. O painel fala do **sistema**: o que
entrou, o que está travado, quanto há no cofre. O tom é sala de operações — densa,
viva, sem gráfico decorativo. Tipografia e paleta do resto do produto (void,
alabaster, ember; `font-mono`; `tabular-nums`).

## Acesso

Rota `/admin`, server-side. Sem sessão ou sem `users.is_admin = true`, o painel
não existe para o usuário: redirecione para `/login` (sem sessão) ou devolva 404
(com sessão sem papel) — não mostre a moldura.

## Contrato de dados

### `GET /api/admin/overview`

Resposta 200 (`Cache-Control: no-store`):

```json
{
  "generatedAt": "2026-12-02T21:33:05.972565+00:00",
  "orgs": 29,
  "users": 26,
  "runsByState": { "done": 9, "error": 4, "pending": 3 },
  "runs24h": 7,
  "oldestPendingSeconds": 1279,
  "creditsSettled24h": 0
}
```

- `runsByState` é aberto: nunca assuma um conjunto fixo de estados.
- `oldestPendingSeconds` é o que dói. Acima de ~900 s, destaque (ember).
- `creditsSettled24h` é consumo, em créditos, não em reais.

Erros: `403 {"code":"forbidden"}` sem papel; `401 {"code":"unauthorized"}` sem sessão.

**Todas as rotas `/api/admin/*` aceitam só sessão (cookie).** Uma API key — mesmo
criada por um admin — recebe `403`: a chave é credencial de uma org, não do
operador. A tela usa o cookie da sessão; não ofereça chave como alternativa.

### `POST /api/admin/credits`

Corpo: `{ "orgId": "<uuid>", "delta": 100, "reason": "cortesia de lançamento" }`

- `delta` inteiro, positivo concede, negativo estorna; **zero é recusado**.
- `reason` obrigatório (3–200 caracteres).
- Sucesso: `201 { "ok": true, "balance": 100 }` — o saldo **novo**, vindo do servidor.
- Erros: `409 { "code": "conflict", "message": "saldo insuficiente para estornar: ..." }`,
  `409 { "code": "conflict", "message": "organização não existe" }`,
  `403` sem papel, `400` corpo inválido.
- Org recém-cadastrada não tem carteira: a primeira concessão a cria (saldo 0 + delta).
- **Não é idempotente.** Dois envios = dois ajustes. Desabilite o botão até a
  resposta chegar; não reenvie automaticamente em erro de rede — recarregue o
  overview/lista de orgs e mostre o saldo atual antes de o operador tentar de novo.

O ajuste já grava em `credit_transactions` e no `audit_log`. A tela não repete
nenhum cálculo: mostra `balance` da resposta e recarrega o overview.

## Fatia 2 — listas

As duas rotas seguem o mesmo formato de página:

```json
{ "items": [ ... ], "nextCursor": "<string opaca>" | null }
```

- `limit` opcional, inteiro 1–200, padrão 50.
- `cursor`: devolva o `nextCursor` da página anterior **sem mexer**. É opaco; não
  decodifique, não monte. `nextCursor: null` = acabou.
- Instantes vêm em ISO-8601 com microssegundos (`+00:00`). Formate na tela; não
  use como chave.
- Erros comuns às duas: `401 {"code":"unauthorized"}` sem sessão,
  `403 {"code":"forbidden"}` sem papel ou com API key, `400 {"code":"bad_request"}`
  para `limit` fora da faixa, `orgId` que não é uuid ou cursor inválido,
  `500 {"code":"internal_error"}`. Todas com `Cache-Control: no-store`.

### `GET /api/admin/orgs` (fatia 2)

Orgs da mais nova para a mais antiga. Resposta real (`?limit=1`):

```json
{
  "items": [
    {
      "id": "66666666-6666-4666-8666-666666666666",
      "name": "Acme Seguros",
      "slug": "acme-seguros",
      "balance": 140,
      "lastRun": { "at": "2026-12-02T22:01:13.468865+00:00", "state": "running" },
      "runs30d": 2,
      "createdAt": "2026-12-02T22:02:48.464693+00:00"
    }
  ],
  "nextCursor": "MjAyNi0xMi0wMlQyMjowMjo0OC40NjQ2OTMrMDA6MDB8NjY2NjY2NjYtNjY2Ni00NjY2LTg2NjYtNjY2NjY2NjY2NjY2"
}
```

- `balance`: créditos. Org sem carteira vem `0` — é real, não "carregando".
- `lastRun`: `null` quando a org nunca rodou. `state` é aberto (hoje `pending`,
  `running`, `done`, `error`).
- `runs30d`: runs iniciados nos últimos 30 dias, qualquer estado.
- A ordem das chaves no JSON não é garantida.
- Sem busca nem filtro nesta fatia. O botão "conceder crédito" de cada linha usa
  `id` em `POST /api/admin/credits` e substitui `balance` pelo valor devolvido.

### `GET /api/admin/runs` (fatia 2)

A fila: só runs em `pending` ou `running`, **de quem espera há mais tempo para
quem acabou de entrar**. Runs terminados (`done`, `error`) não aparecem.
Parâmetro opcional `orgId=<uuid>` restringe a uma org (link "ver fila" da tela
de orgs). Resposta real (`?orgId=…&limit=1`):

```json
{
  "items": [
    {
      "id": "2e26db87-630d-4361-bc91-d95e3b19e2d3",
      "orgId": "66666666-6666-4666-8666-666666666666",
      "orgName": "Acme Seguros",
      "assetId": "9bcc8b72-4084-49a2-b1ec-55a31352f92b",
      "target": "app.acme.com.br",
      "state": "pending",
      "profile": "standard",
      "startedAt": "2026-12-02T21:50:14.468865+00:00",
      "ageSeconds": 754,
      "authorizationId": null
    }
  ],
  "nextCursor": "MjAyNi0xMi0wMlQyMTo1MDoxNC40Njg4NjUrMDA6MDB8MmUyNmRiODctNjMwZC00MzYxLWJjOTEtZDk1ZTNiMTllMmQz"
}
```

- `ageSeconds`: idade no instante da resposta, calculada no servidor. Para um
  contador ao vivo, some o tempo decorrido desde o fetch; não recalcule a partir
  de `startedAt` com o relógio do navegador.
- `startedAt` é a criação do run (entrada na fila), não o início da execução.
- `profile`: `quick` | `standard` | `deep`.
- `authorizationId`: `null` = run sem autorização de teste vinculada (legado ou
  portão desligado). Mostre como "sem autorização", não esconda.
- `target`: o valor do alvo (domínio/IP/URL) como o cliente cadastrou.
- Página com `orgId` só contém runs dessa org; sem `orgId`, todas.
- Fila vazia: `{ "items": [], "nextCursor": null }`.

## O que já existe e deve ser reusado

- `components/hud/frame` (`Frame`) e `SectionShell` — a moldura do produto.
- Tokens do Tailwind do repo (`void-900/950`, `alabaster-100/300/400`, `ember`,
  `ember-text`), `text-h2`, `text-micro`, `font-mono`, `tabular-nums`.
- `app/(app)/` tem o layout da área logada; o painel pode viver sob ele.

## Regras

1. Nada de endpoint novo, RLS aberto ou consulta direta ao banco na tela.
2. Não invente números: estado vazio é vazio, erro é erro, carregando é carregando.
3. O overview tem de caber numa faixa no topo; orgs e fila são listas paginadas (fatia 2).
4. Nenhuma ação destrutiva sem motivo digitado. Conceder/estornar é auditado.
5. `pt-BR` em todo texto visível.

## Aceite

- [ ] `/admin` sem sessão redireciona; com sessão sem `is_admin`, 404.
- [ ] A faixa mostra os 6 números do overview e não quebra com `runsByState` vazio.
- [ ] `oldestPendingSeconds` acima de 900 s ganha destaque visual.
- [ ] Conceder crédito atualiza o saldo com o valor devolvido pelo servidor.
- [ ] Estorno maior que o saldo mostra a mensagem do 409, sem perder o formulário.
- [ ] Nenhuma chamada a mais que uma por carregamento e uma por ajuste.
- [ ] (fatia 2) Orgs e fila paginam só pelo `nextCursor`; "carregar mais" some com `null`.
- [ ] (fatia 2) Org sem runs mostra `lastRun` vazio, sem quebrar a linha.
- [ ] (fatia 2) A fila destaca `ageSeconds` acima de 900 s, como o overview.
- [ ] (fatia 2) Botão de ajuste fica desabilitado enquanto o POST não responde.

## Fora desta fatia

Revogar API key, cancelar/reenfileirar run, busca de orgs, histórico de
runs terminados, heartbeat do worker. Não construa contra dados que ainda não existem.
