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

### `POST /api/admin/credits`

Corpo: `{ "orgId": "<uuid>", "delta": 100, "reason": "cortesia de lançamento" }`

- `delta` inteiro, positivo concede, negativo estorna; **zero é recusado**.
- `reason` obrigatório (3–200 caracteres).
- Sucesso: `201 { "ok": true, "balance": 100 }` — o saldo **novo**, vindo do servidor.
- Erros: `409 { "code": "conflict", "message": "saldo insuficiente para estornar: ..." }`,
  `403` sem papel, `400` corpo inválido.

O ajuste já grava em `credit_transactions` e no `audit_log`. A tela não repete
nenhum cálculo: mostra `balance` da resposta e recarrega o overview.

## O que já existe e deve ser reusado

- `components/hud/frame` (`Frame`) e `SectionShell` — a moldura do produto.
- Tokens do Tailwind do repo (`void-900/950`, `alabaster-100/300/400`, `ember`,
  `ember-text`), `text-h2`, `text-micro`, `font-mono`, `tabular-nums`.
- `app/(app)/` tem o layout da área logada; o painel pode viver sob ele.

## Regras

1. Nada de endpoint novo, RLS aberto ou consulta direta ao banco na tela.
2. Não invente números: estado vazio é vazio, erro é erro, carregando é carregando.
3. O overview tem de caber numa faixa no topo; a lista de orgs vem da fatia 2.
4. Nenhuma ação destrutiva sem motivo digitado. Conceder/estornar é auditado.
5. `pt-BR` em todo texto visível.

## Aceite

- [ ] `/admin` sem sessão redireciona; com sessão sem `is_admin`, 404.
- [ ] A faixa mostra os 6 números do overview e não quebra com `runsByState` vazio.
- [ ] `oldestPendingSeconds` acima de 900 s ganha destaque visual.
- [ ] Conceder crédito atualiza o saldo com o valor devolvido pelo servidor.
- [ ] Estorno maior que o saldo mostra a mensagem do 409, sem perder o formulário.
- [ ] Nenhuma chamada a mais que uma por carregamento e uma por ajuste.

## Fora desta fatia

Runs por estado na fila (precisa de `GET /api/admin/runs`), revogar API key,
heartbeat do worker. Não construa contra dados que ainda não existem.
