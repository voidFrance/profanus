# Relatório de Auditoria E2E — Profanus PTaaS (2026-12-08)

- **Repositório:** `/home/teteu/Projects/profanus` (`integ/pilot-2026-12-03`, HEAD `27408ee`)
- **Ambiente testado:** Local (`http://127.0.0.1:3000`, Next.js 15.5.29 dev + Postgres local `profanus-pg` em `127.0.0.1:5433`). Nenhum acesso a `/srv` ou `tisme`. Nenhum segredo de `.env` exposto.
- **Escopo exercitado:** Funil completo com três perfis (usuário novo, usuário pagante e dono do alvo/segunda organização para testes cross-org e RLS) cobrindo Auth, Ativos/DNS, Autorização, Créditos/Webhook, Runs/Worker/Portal e Segurança Transversal.

---

## 1. Quebrado (falhas funcionais, fluxos incompletos ou vulnerabilidades reais)

Ordenado por gravidade (`blocker` → `alto` → `médio` → `baixo`).

| id | gravidade | tela ou rota | ficheiro:linha | passos para reproduzir | esperado | obtido | prova |
|---|---|---|---|---|---|---|---|
| E2E-01 | blocker | `GET /p/<token>` e `/runs/:id` | `PTAAS/app/app/` (rota `p/[token]/page.tsx` inexistente) e `PTAAS/app/db/schema.ts:37` | 1. Acessar `GET http://127.0.0.1:3000/p/qualquer-token-teste` sem sessão.<br>2. Abrir `/runs/:id` procurando link compartilhável do portal. | Portal público do laudo `/p/<token>` acessível sem sessão para tokens válidos (e 404 para inválidos), com geração/link no console. | A rota `/p/[token]` **não existe** no branch `integ/pilot-2026-12-03` (apesar de `orgs.portalRevokedBefore` já estar no schema). Qualquer acesso retorna 404. | `GET /p/qualquer-token-teste` → `HTTP 404` (`len=33905`). `find PTAAS/app/app -name '*p*'` confirma ausência de `app/p/[token]/page.tsx`. |
| E2E-02 | blocker | `/assets/:id` e `POST /api/runs` | `PTAAS/app/app/(app)/assets/[id]/page.tsx:83-108` e `PTAAS/app/app/api/runs/route.ts:145-168` | 1. Criar ativo, verificar posse, declarar autorização e ter créditos.<br>2. Tentar iniciar a primeira varredura na tela `/assets/:id`.<br>3. Chamar `POST /api/runs` com `{"assetId":"...","profile":"standard"}`. | Botão/ação para iniciar a primeira varredura no alvo e criação automática do run quando todos os pré-requisitos (posse, autorização, créditos) estão ok. | Não há botão de iniciar/solicitar varredura em `/assets/:id` (só existe `RerunButton` no dashboard para reteste). E `POST /api/runs` está depreciado (`Deprecation: true`) e **nunca cria run** — apenas grava `run_requests` (`state: "requested"`) aguardando aprovação manual de operador via `/api/internal/operator/runs`. | `POST /api/runs` → `HTTP 202`, header `Deprecation: true`, body `{"requestId":"86852f45-a1f0-473b-af7e-05c5fff3fc35","state":"requested"}`. `assets/[id]/page.tsx` só exibe `<AssetActions />`, `<AuthorizationPanel />` e tabela de runs. |
| E2E-03 | blocker | `DELETE /api/assets/:id/authorization` e `/assets/:id` | `PTAAS/app/app/api/assets/[id]/authorization/route.ts:43-245` e `PTAAS/app/app/(app)/assets/[id]/authorization-panel.tsx:109-150` | 1. Declarar autorização em `/assets/:id`.<br>2. Tentar revogar via UI ou via `DELETE /api/assets/:id/authorization`. | Endpoint e botão de revogação que marquem `revoked_at = now()`, bloqueiem novas varreduras e invalidem a carta. | Não existe método `DELETE` (nem `PATCH`) na rota de autorização e não existe botão de revogação na UI. Só há revogação implícita ao declarar outra autorização por cima. | `DELETE /api/assets/<id>/authorization` → `HTTP 405 Method Not Allowed`. |
| E2E-04 | alto | `POST /api/keys`, `DELETE /api/keys/:id`, `POST /api/keys/:id/rotate`, `POST /api/auth/password-reset` | `PTAAS/app/lib/csrf.ts:150-155`, `PTAAS/app/app/api/keys/route.ts:102-116`, `PTAAS/app/app/api/keys/[id]/route.ts:19-28`, `PTAAS/app/app/api/keys/[id]/rotate/route.ts:20-29`, `PTAAS/app/app/api/auth/password-reset/route.ts:56` | 1. Com cookie `__Host-sess` válido, enviar `POST /api/keys` (ou `DELETE /api/keys/:id`, ou `POST /api/auth/password-reset`) **sem** `Origin`, **sem** `Sec-Fetch-Site` e **sem** `x-csrf-token`.<br>2. Adicionar o cabeçalho `Authorization: Bearer placeholder`. | `HTTP 403 Forbidden` (`Missing CSRF token`), pois `/api/keys*` exige sessão (`getSessionFromRequest`) e `/api/auth/password-reset` não autentica Bearer. | `requireCsrfForRequest()` pula toda a checagem CSRF ao detectar qualquer `Authorization: Bearer ...`, permitindo criar/revogar chaves de API e disparar reset de senha sem CSRF. | `POST /api/keys` (sem Origin/x-csrf-token + `Authorization: Bearer placeholder` + cookie) → `HTTP 201` (`prefix: "pf_9bfbcd1a7a24"`). `DELETE /api/keys/:id` → `HTTP 200 {"revoked":true,...}`. `POST /api/auth/password-reset` → `HTTP 202 {"ok":true}`. |
| E2E-05 | alto | `/assets/:id` (Painel de Autorização) | `PTAAS/app/app/(app)/assets/[id]/authorization-panel.tsx:93-150` | 1. Declarar autorização e deixar expirar (`window_to < now()`) ou revogar no banco.<br>2. Abrir `/assets/:id`. | Exibir estado "Expirada"/"Revogada" **e** renderizar `<AuthorizationDeclare />` para o cliente declarar nova autorização. | `<AuthorizationDeclare />` só é renderizado no ramo `if (!auth)` (linha 100). Quando a autorização expira, o texto manda *"Declare uma nova autorização para varrer este alvo"*, mas não há formulário nem botão na tela. | `GET /assets/<id>` com autorização expirada → `HTTP 200`, `mostra_expirada=True`, `mostra_form_redeclarar=False`. |
| E2E-06 | alto | `/assets/:id` (Prova de posse vencida > 7 dias) | `PTAAS/app/app/(app)/assets/[id]/data.ts:51-59`, `PTAAS/app/app/(app)/assets/[id]/page.tsx:38,60,83-89`, `PTAAS/app/app/(app)/assets/[id]/asset-actions.tsx:134` | 1. Marcar um ativo com `verified_at = now() - interval '8 days'` e `verification_expires_at = now() - interval '1 day'`.<br>2. Abrir `/assets/:id`. | Exibir posse como expirada/pendente e mostrar o painel com o botão "Verificar" para reverificação. | `getAssetDetail()` não seleciona `verificationExpiresAt`; `page.tsx` avalia apenas `asset.verifiedAt !== null` e mostra selo "Verificado" escondendo o botão de verificar. O cliente fica impossibilitado de reverificar pela UI. | `GET /assets/<id>` com `verification_expires_at < now()` → `HTTP 200`, `mostra_verificado=True`, `mostra_btn_verificar=False`. |
| E2E-07 | alto | `POST /api/auth/password-reset/confirm` | `PTAAS/app/app/api/auth/password-reset/confirm/route.ts:45-52` | Enviar `POST /api/auth/password-reset/confirm` com `token` e `password` válidos, omitindo `Origin`, `Sec-Fetch-Site` e `x-csrf-token`. | Verificação de mesma origem (`assertSameOrigin`) quando headers presentes ou `requireCsrf`, como nas demais rotas de auth. | Aceita a requisição sem nenhuma validação de CSRF/Origin. | `POST /api/auth/password-reset/confirm` sem Origin/CSRF → `HTTP 200 {"ok":true}`. |
| E2E-08 | médio | `/runs/:id` (Download do laudo) | `PTAAS/app/app/(app)/runs/[id]/page.tsx:1-226` (API existente em `PTAAS/app/app/api/runs/[id]/report/route.ts:90-166`) | Concluir um run (`state = 'done'`) com `report.md`/`report.json`/`report.sarif` gerados e abrir `/runs/:id`. | Botões/links na página do run para baixar o laudo (`md`, `json`, `sarif`) ou imprimir/baixar PDF. | A página `/runs/:id` não possui nenhum link para `/api/runs/:id/report`; o cliente não consegue baixar o laudo pela interface. | Inspeção completa de `PTAAS/app/app/(app)/runs/[id]/page.tsx` (linhas 1–226): zero referências a `/report`. |
| E2E-09 | médio | `POST /api/assets` | `PTAAS/app/app/api/assets/route.ts:199-203` e `PTAAS/app/db/schema.ts:95-127` | Enviar dois `POST /api/assets` com `{"kind":"domain","value":"qa-target.invalid"}` na mesma org (sem `Idempotency-Key`). | `HTTP 409 Conflict` (ou retornar o ativo já existente) impedindo duplicação do mesmo domínio na org. | Cria múltiplos registros duplicados do mesmo domínio na mesma org, cada um com um `verifyToken` diferente. | 1.º `POST /api/assets` → `HTTP 201` (`id=3a6b00cd...`, `verifyToken=05479a...`); 2.º `POST /api/assets` → `HTTP 201` (`id=3c98b990...`, `verifyToken=00b72f...`). |
| E2E-10 | médio | `POST /api/auth/password-reset` | `PTAAS/app/app/api/auth/password-reset/route.ts:47-51` | Disparar 4 requisições `POST /api/auth/password-reset` para o mesmo e-mail em menos de 1 hora. | `HTTP 429` com cabeçalho HTTP `Retry-After: <segundos>`. | `tooMany()` passa `{'Retry-After': ...}` como 4.º argumento (`extra` do JSON) de `apiError()` em vez do 5.º (`headers`). O header HTTP `Retry-After` sai ausente. | `HTTP 429`, `hdr_retry=None`, body `{"code":"rate_limited","message":"Too many reset requests","Retry-After":"3600"}`. |
| E2E-11 | médio | `DELETE /api/keys/:id` | `PTAAS/app/app/api/keys/[id]/route.ts:15-80` | Enviar requisições repetidas em `DELETE /api/keys/<uuid>`. | Rate limit por usuário/IP compatível com `POST /api/keys` e `POST /api/keys/:id/rotate`. | Rota não chama `limitIpAndUser` nem qualquer limitador de aplicação. | Código de `PTAAS/app/app/api/keys/[id]/route.ts` não importa nem chama `lib/ratelimit`. |
| E2E-12 | baixo | Todas as rotas (`middleware.ts`) + `/api/healthz` | `PTAAS/app/middleware.ts:98-130,140` | Executar `curl -i http://127.0.0.1:3000/api/healthz`. | `x-nonce` apenas nos headers internos da requisição para o Next.js (não exposto na resposta); `/api/healthz` isento do limite de 30 req/min. | `response.headers.set(NONCE_HEADER, nonce)` expõe o nonce da CSP em todas as respostas HTTP; `/api/healthz` consome rate limit de 30 req/min (`x-ratelimit-remaining: 29`), podendo falhar sob monitoramento/probes frequentes. | `curl -i http://127.0.0.1:3000/api/healthz` retornou `x-nonce: MmRkYzA4...`, `x-ratelimit-limit: 30`, `x-ratelimit-remaining: 29`. |
| E2E-13 | baixo | `GET /lab/ascii` e `GET /lab/sentinela` | `PTAAS/app/app/lab/ascii/page.tsx:1-12` e `PTAAS/app/app/lab/sentinela/page.tsx:1-32` | Acessar `/lab/ascii` e `/lab/sentinela` sem sessão. | Páginas internas de laboratório bloqueadas em produção ou restritas a sessão/admin. | Respondem `HTTP 200` publicamente sem autenticação. | `GET /lab/ascii` → `HTTP 200` (`37523` bytes); `GET /lab/sentinela` → `HTTP 200` (`38980` bytes). |
| E2E-14 | baixo | `/api/credits/payments/:id` e `/api/assets/:id/verify` vs `/api/runs/:id` e `/api/findings/:id` | `PTAAS/app/app/api/credits/payments/[id]/route.ts:53-55` e `PTAAS/app/app/api/assets/[id]/verify/route.ts:476-479` | Enviar ID não-UUID (`not-a-uuid`) versus UUID inexistente em cada rota. | Contrato uniforme de erro entre recursos UUID (ex.: `404` para ambos ou `400` para formato inválido em todos). | `/api/runs` e `/api/findings` retornam `404` para `not-a-uuid`; `/api/credits/payments` e `/api/assets/:id/verify` retornam `400` para `not-a-uuid` e `404` para UUID ausente. | `GET /api/runs/not-a-uuid` → `404`; `GET /api/credits/payments/not-a-uuid` → `400`; `POST /api/assets/not-a-uuid/verify` → `400`. |

---

## 2. Faz, mas engana (mensagem errada, estado que não refresca, promessa sem mecanismo ou UX enganosa)

| id | gravidade | tela ou rota | ficheiro:linha | passos para reproduzir | esperado | obtido | prova |
|---|---|---|---|---|---|---|---|
| E2E-15 | alto | `/assets/:id` (`AuthorizationDeclare`) | `PTAAS/app/app/(app)/assets/[id]/authorization-declare.tsx:67-75` vs `PTAAS/app/app/api/assets/[id]/authorization/route.ts:241` | 1. Remover aceite de termos correntes do usuário.<br>2. Tentar declarar autorização na UI de `/assets/:id`. | Mensagem de erro acompanhada do link `"Aceitar os termos"` apontando para `/termos`. | A API devolve `acceptAt: "/termos"` na raiz do JSON (`apiError`), mas o componente lê `body?.detail?.acceptAt` (sempre `undefined`). O link nunca é renderizado. | Resposta real da API: `HTTP 409 {"code":"consent_required","message":"Aceite a versão corrente dos Termos e da Política de Privacidade","acceptAt":"/termos"}`. Código em `authorization-declare.tsx:73` acessa `body?.detail?.acceptAt`. |
| E2E-16 | alto | `POST /api/runs`, `POST /api/run-requests` e `POST /api/internal/operator/runs` | `PTAAS/app/lib/run-requests.ts:68-135` e `PTAAS/app/.env` | 1. Com 0 créditos ou autorização expirada, chamar `POST /api/runs` ou `POST /api/run-requests`.<br>2. Com 50 créditos, pedir e aprovar 2 runs simultâneos na mesma org. | 1. Validar créditos/posse/autorização já na abertura do pedido (ou sinalizar claramente).<br>2. Bloquear 2 runs simultâneos na mesma org (`409 limit_active`). | 1. O pedido é aceito (`201`/`202 requested`) mesmo com 0 créditos ou autorização expirada; o cliente só descobre a falha quando o operador tenta aprovar.<br>2. Dois runs simultâneos na mesma org passaram (`HTTP 201` + `HTTP 201`) porque `PROFANUS_ORG_MAX_ACTIVE` no `.env` local relaxa/desabilita o teto default `1`. | `POST /api/runs` com 0 créditos → `HTTP 202 {"state":"requested"}`. Dois `POST /api/internal/operator/runs` simultâneos → `HTTP 201` (`runId=949044d7...`) e `HTTP 201` (`runId=a1de1510...`). |
| E2E-17 | médio | `POST /api/assets/:id/authorization` | `PTAAS/app/app/api/assets/[id]/authorization/route.ts:65,182` vs `PTAAS/app/lib/consent.ts:95` | Chamar `POST /api/assets/:id/authorization` num ambiente sem headers `X-Real-IP` nem `X-Forwarded-For` (onde `resolveClientIp` retorna `'unknown'`). | Sanitizar com `isIP(ip) ? ip : null` antes de gravar em coluna Postgres `inet`, igual a `lib/consent.ts:95`. | Em `next dev`, o Next injeta `x-forwarded-for` local e mascara o defeito; porém se `ip === 'unknown'`, o `INSERT` na coluna `inet` (`accepted_ip`) falha com erro Postgres `22P02` (`HTTP 500`). | `authorization/route.ts:65` obtém `ip = resolveClientIp(request)` (retorna `'unknown'` sem headers) e passa direto para `acceptedIp: ip` na linha 182. |
| E2E-18 | médio | `/assets/creditos` vs `/creditos` | `PTAAS/app/app/(app)/assets/creditos/page.tsx:1-190` e `PTAAS/app/app/(app)/creditos/page.tsx:1-106` | Navegar para `/assets/creditos` e comparar com `/creditos`. | Uma única tela coesa de créditos (mostrando saldo, custo por perfil, compra via Pix e extrato). | Existem duas telas redundantes: `/assets/creditos` mostra os custos por perfil (`Quick/Standard/Deep`) mas não permite comprar; `/creditos` tem o checkout Pix mas não informa quantos créditos cada perfil consome. | Duas rotas ativas no App Router com conteúdos parcialmente sobrepostos e incompletos. |
| E2E-19 | baixo | `POST /api/auth/logout` | `PTAAS/app/app/api/auth/logout/route.ts:29-35` | Efetuar logout autenticado e inspecionar `Set-Cookie` e `Cache-Control`. | Expirar tanto `__Host-sess` quanto `__Host-csrf` e devolver `Cache-Control: no-store`. | Expira apenas `__Host-sess=` (mantendo o cookie `__Host-csrf` no cliente) e não define `Cache-Control: no-store` no handler. | `POST /api/auth/logout` → `HTTP 200`, `set-cookies=['__Host-sess=']`. |

---

## 3. Verificação dos itens já conhecidos (não contados como achados novos)

1. **UI para declarar autorização (`27408ee`):** Confirmado presente em `PTAAS/app/app/(app)/assets/[id]/authorization-panel.tsx:100`, mas restrito ao caso `!auth` (ver E2E-05 e E2E-15).
2. **`schema_migrations` em produção (`version` vs `filename/sha256`):** Não tocado (auditoria estritamente local).
3. **`PROFANUS_ALLOW_FIXTURE_RUNS=1` em produção:** Não tocado (auditoria estritamente local).
4. **Cadência e retenção prometidas em `/precos` sem mecanismo:** Confirmado em `PTAAS/app/app/precos/plans.ts:115-125` ("verificada toda a semana", "5 alvos") sem scheduler nem rotina de expurgo no código.
5. **TXT de posse só no nome exacto e `_profanus.<ativo>`:** Confirmado em `PTAAS/app/app/api/assets/[id]/verify/route.ts:217` (`const names = [domain, '_profanus.' + domain]`); não busca domínio pai para subdomínios.
6. **`worker: node --test` flaky (P0.1):** Confirmado — executou com falha em `recover: done sem evidência => re-grava ou evidence_lost; prune de nonces > 7 dias` por `duplicate key value violates unique constraint "hmac_nonces_pkey"` (`Key (nonce)=(new) already exists`).

---

## 4. Pontos validados que funcionaram corretamente

- **Auth anti-enumeração e ciclo de vida:** `/api/auth/register` devolve `202` igual para e-mail novo, pendente e já cadastrado; `verify-email` invalida token após uso e rejeita expirado (`303 /login?verify=invalid`); `password-reset/confirm` exige senha forte (≥ 12 chars com minúscula, maiúscula e dígito) e revoga todas as sessões anteriores (`401` imediato); `logout` revoga a sessão no banco (`401` imediato).
- **Isolamento multi-tenant / RLS / IDOR:** Verificado entre duas orgs (`Org1` e `Org2`) em `POST /api/assets/:id/verify`, `POST /api/runs`, `GET /api/runs/:id`, `GET /api/runs/:id/report` e `GET /api/assets/:id/authorization-letter` — todos devolveram `404` sem vazar dados alheios.
- **Validação de autorização (API):** Rejeita corretamente `windowTo < windowFrom` (`400`), janela > 366 dias (`400`), `maxRps` 0 e 101 (`400`), `declaredPowers` ausente (`409 authorization_missing`), falta de consentimento (`409 consent_required`) e autorização expirada no disparo (`409 authorization_expired`).
- **Webhook AbacatePay:** Rejeita assinatura/segredo inválidos (`401`), rejeita valor divergente (`422`), confirma pagamento válido (`200 confirmed`) e é idempotente em reenvio (`200 already_approved`, saldo creditado uma única vez).
- **Escopos de chave de API e CSRF padrão:** Chave `read` é bloqueada em `POST /api/assets` (`403`) e autorizada em `GET /api/assets` (`200`); rotas `POST /api/assets`, `/api/consents`, `/api/run-requests`, `/api/runs`, `/api/credits/checkout` bloqueiam requisições sem `Origin` e sem `x-csrf-token` (`403`).
- **Headers de segurança:** `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `COOP`, `CORP`, `Permissions-Policy` e CSP com nonce presentes.

---

## 5. As 3 coisas que impedem vender hoje

1. **O funil pago morre antes do valor ser entregue (E2E-01, E2E-02, E2E-08):** O cliente cria conta, prova posse, declara autorização e compra créditos — mas **não tem botão para iniciar a primeira varredura** em `/assets/:id`, **não tem botão para baixar o laudo** em `/runs/:id`, e o **portal público `/p/<token>` não existe neste branch** (404). Sem conseguir disparar o scan nem entregar o laudo compartilhável, não há produto entregável ponta a ponta.
2. **Autorização sem ciclo de vida completo na UI e na API (E2E-03, E2E-05, E2E-06, E2E-15):** Não é possível **revogar** uma autorização (405 e sem botão), não é possível **re-declarar** quando expira (formulário escondido), não é possível **reverificar** posse após 7 dias na UI (selo continua "Verificado"), e o link de aceite de termos em `consent_required` está quebrado (`body?.detail?.acceptAt`). Qualquer cliente real trava na primeira semana.
3. **Bypass de CSRF em gestão de chaves de API e reset de senha (E2E-04, E2E-07):** `requireCsrfForRequest()` aceita qualquer `Authorization: Bearer <lixo>` para desligar a checagem CSRF em rotas autenticadas exclusivamente por cookie (`/api/keys`, `/api/keys/:id`, `/api/keys/:id/rotate`) e em `/api/auth/password-reset`, além de `/api/auth/password-reset/confirm` não ter nenhuma checagem de origem. Para um produto de segurança ofensiva (PTaaS), esse tipo de falha em autenticação/chaves compromete a credibilidade no primeiro teste de um cliente técnico.

## 6. As 3 coisas que impedem escalar

1. **Disparo de runs dependente de operador humano + fila sem pré-validação (E2E-02, E2E-16):** `POST /api/runs` e `POST /api/run-requests` aceitam pedidos mesmo sem créditos ou com autorização expirada e dependem de aprovação manual via `/api/internal/operator/runs`. Sem self-serve automático (validando créditos/posse/autorização no ato e enfileirando direto para o worker) e sem teto ativo (`PROFANUS_ORG_MAX_ACTIVE`) consistente, a operação não escala além de poucos clientes piloto.
2. **Promessas de plano sem automação nem enforcement (conhecido + E2E-09):** `/precos` vende cadência periódica ("toda a semana"), limite de alvos ("5 alvos") e retenção de evidências, mas não existe scheduler recorrente, não existe cota de alvos (a org consegue inclusive criar domínios duplicados ilimitadamente — E2E-09) e não existe rotina de expurgo/retenção de evidências em disco.
3. **Observabilidade e confiabilidade operacional frágeis (conhecido P0.1 + E2E-12):** O worker ainda tem suíte de testes não determinística (colisão em `hmac_nonces`), `/api/healthz` está sujeito ao rate limit de 30 req/min no middleware (risco de falsos alertas de saúde sob monitoramento/load balancer) e há desalinhamento de branch entre `integ/pilot-2026-12-03` e produção (onde `/p/<token>` existe fora do branch principal).

---

## 7. Depois das correções (2026-12-08 — Infraestrutura, Cerco e Grafo)

- **Deploy de destino:** `20261208T173529Z-2471b05` (`BUILD_SHA: 2471b05`, branch `integ/pilot-2026-12-03`)
- **Commits aplicados:**
  - `5b3ff53` — `fix(deploy): criar home 0700 e exportar HOME/TMPDIR para uids do cerco` (`PTAAS/deploy/tisme/instalar.sh`, `PTAAS/deploy/tisme/profanus-egress` e espelho `/home/teteu/profanus-egress-install.sh`)
  - `a846738` — `feat(deploy): publicar grafo profanus-kb atomicamente e repassar PROFANUS_KB ao motor` (`PTAAS/deploy/publish-kb.sh`, `PTAAS/deploy/profanus-worker.service`, `PTAAS/worker/index.mjs` e `/home/teteu/profanus-deploy-commit.sh`)
  - `2471b05` — `fix(app): remover import node:net de lib/client-ip para Edge Runtime` (`PTAAS/app/lib/client-ip.ts`, desbloqueou `next build` em produção)
- **Migração aplicada em produção:** `0020_authorization_ip_source.sql` (idempotente, adicionou `authorizations.accepted_ip_source`)
- **Backup de ambiente criado:** `/etc/profanus/profanus.env.bak.20261208T173825Z` antes de gravar `PROFANUS_KB=/srv/profanus/kb/graph.json`
- **Grafo publicado:** `/srv/profanus/kb/graph.json` (`88.650.337` bytes, `sha256: 4dc9f85a97455632529725f341d23b25b1b1df635abc859827b1f4e2b1aefab8`, idempotência confirmada na 2ª execução de `publish-kb.sh`)
- **Validação do cerco (`./instalar.sh --check`):** antes acusava `3 peca(s) em falta` (homes de `prof-scan`/`prof-passive` ausentes e binário divergente); após `./instalar.sh`, `home_cerco=/home/prof-passive tmp_gravavel=sim rc_do_cerco=0`, `tcp/443: abre (certo)`, `tcp/80: fechado (certo)`, e `--check` fechou em `== tudo no lugar ==`.

### Comparação de run real em `profanus.com.br` (perfil `quick`)

- **Run anterior (baseline):** `da2d74c4-0417-4071-999d-a41c4544969d` (deploy `20261208T165528Z-fb07bd2`)
- **Run novo (pós-correções):** `39b2a5b4-3e29-41bc-9487-ad9d2dd5195f` (deploy `20261208T173529Z-2471b05`, duração `62,4 s`, `engine.code: 0`, `callbackFailures: 0`, `evidenceInserted: 14`)

| Métrica / Ferramenta | Antes (`da2d74c4`) | Depois (`39b2a5b4`) | Prova / Observação |
|---|---:|---:|---|
| `e0` status / erros | `degraded` / 2 erros | `ok` / 0 erros | `subfinder` e `tlsx` deixaram de falhar com `rc=1 permission denied` |
| `e0` `subfinder` (itens) | `0` (`rc=1`) | `0` (`rc=0`) | Executou sem erro; domínio sem subdomínios passivos retornados |
| `e0` `tlsx` (itens) | `0` (`rc=1`) | `0` (`rc=0`) | Executou sem erro |
| `e0` `dnsx` (itens) | `0` | `0` (`rc=0`) | Executou sem erro |
| `e0` `httpx` (itens) | `0` | `0` (`rc=0`) | Executou sem erro (sem hosts devolvidos no E0; investigação de coleta do E0 fica no território `PTAAS/engine`) |
| `e1` status / erros | `degraded` / 2 erros | `ok` / 0 erros | `katana` e `ffuf` deixaram de falhar com `rc=1` |
| `e1` `katana` (itens) | `0` (`rc=1`) | `1` (`rc=0`, 409 B) | `e1-katana-profanus.com.br.jsonl` gravado |
| `e1` `ffuf` (palavras testadas) | `0` (`rc=1`) | `41` (`rc=0`, 2.147 B) | `e1-ffuf-profanus.com.br.json` gravado |
| `e1` observações (endpoints) | `11` | `14` | `robots/sitemap/openapi` 11 → 17; 14 endpoints consolidados |
| Uso do grafo no laudo (`report.md`) | Modo degradado (ausente, 5.843 B) | **Ativo e declarado** (6.944 B) | Seção `## Base de conhecimento` declara `profanus-kb` (**87.272 nós de conhecimento, 328.464 arestas, 111.449 trechos citados**) |


## Cerco de egress: por que a varredura saía vazia (08/12/2026)

Sintoma: run terminado em **248 ms**, `counters.engine_failed=1`, laudo com 8 classes em
"Não testado". Diagnóstico feito pelo caminho do motor (`tisme.run`, ssh loopback como
`profanus`), não por dedução.

Duas causas, ambas no cerco:

1. **PATH mínimo dentro do cerco.** O wrapper fixa `PATH=/usr/sbin:/usr/bin:/sbin:/bin`;
as ferramentas vivem em `/home/tisme/go/bin` e ficavam invisíveis. O motor já injeta
   `env PATH="$PATH"` no comando, e isso resolve — mas só quando existe.
2. **DNS morto.** O cerco aceitava DNS **só** para `127.0.0.53` (systemd-resolved) e o
   `resolv.conf` do tisme aponta `1.1.1.1` e `8.8.8.8`. Consequência medida: `getent hosts`
   `rc=2`, `curl: (6) Could not resolve host`, `subfinder`/`dnsx`/`httpx` devolvendo zero
   em menos de 1 s — sem erro no laudo.

Correção: o instalador lê os nameservers do `/etc/resolv.conf` e grava
`/etc/profanus/egress-resolvers` (`127.0.0.53` + os do host); o wrapper renderiza uma regra
de DNS por resolver (v4 com `ip daddr`, v6 com `ip6 daddr`). O render deixou de ler o
`resolv.conf` a cada run (fica determinístico) e aceita `PROFANUS_EGRESS_RESOLVERS` para o
teste. O `--check` do instalador ganhou a peça `resolvers do cerco` e o teste final passou a
exigir `dns=resolve` lá dentro.

Prova (`instalar.sh`, `sudo -u profanus ssh tisme`):

```
home_cerco=/home/prof-passive tmp_gravavel=sim bin=/home/tisme/go/bin/subfinder dns=resolve
rc_do_cerco=0   tcp/443: abre (certo)   tcp/80: fechado (certo)
```

Antes e depois, mesmo alvo e mesmo escopo (`python3 -m profanus run --remote tisme`):

| | antes | depois |
|---|---|---|
| duração do run | 0,25 s | **210 s** |
| katana (URLs rastreadas) | 0 | **659** |
| ffuf (sondas) | 0 | **41** |
| robots/sitemap/openapi | 0 | **17** |
| httpx | falhou (sem DNS) | **1 host, 200** |

Run de prova: `036df62e-82c0-4c5a-9cd4-ce6c94742133` (e0+e1, profile quick). Achados: 0 —
para um site estático é o resultado esperado; o que mudou é que agora há **cobertura** para
sustentar o zero.

Teste de regressão: `engine/tests/test_egress.py::test_resolvers_do_host_entram_no_ruleset`
(25 testes verdes). O helper `render()` do teste fixa `PROFANUS_EGRESS_RESOLVERS` num caminho
inexistente, então o golden não depende do `/etc` da máquina que corre a suíte.
