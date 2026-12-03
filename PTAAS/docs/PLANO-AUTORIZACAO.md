# Plano de autorização verificável (posse → identidade → escopo assinado)

Objetivo: tornar impossível (a) rodar sem posse comprovada, (b) rodar sem autorização
assinada por quem tem poderes, e (c) não conseguir provar, depois, o que foi feito, quando
e de onde. Cada fase tem critério de aceite testável.

Base legal que o desenho atende: art. 154-A do CP (autorização expressa do titular),
Lei 14.063/2020 (assinatura qualificada tem presunção), LGPD arts. 37/39/46/48 (operadora),
Marco Civil art. 15 (guarda de logs), Decreto 7.962/2013 art. 2 (identificação).

---

## F0 — vocabulário e artefato (2h)

Artefato único: `scope.json`, canônico, hasheado, guardado por run. Tudo o mais deriva dele.

```json
{
  "v": 1,
  "run_id": "<uuid>",
  "org":    { "name": "...", "cnpj": "..." },
  "asset":  { "id": "<uuid>", "kind": "domain", "value": "exemplo.com.br",
              "ip_pinned": "203.0.113.10",
              "proof": { "channel": "dns_txt|well_known|meta|signed_email",
                         "name": "_profanus.exemplo.com.br",
                         "value": "profanus-verify=<token>",
                         "at": "2026-12-02T12:00:00Z" } },
  "authorization": { "id": "<uuid>",
                     "signed_by": { "name": "...", "role": "...", "cpf_cnpj": "...", "email": "..." },
                     "pdf_sha256": "...",
                     "window": { "from": "...", "to": "...", "tz": "America/Sao_Paulo" },
                     "max_rps": 5,
                     "methods": ["xss","sqli","idor","domxss"],
                     "exclusions": ["/logout","/admin"],
                     "third_party_infra": null },
  "issued_at": "..." }
```

Canonicalização: chaves ordenadas, UTF-8 NFC, sem espaços, `scope_sha256 = sha256(bytes)`.
O hash entra em `runs.scope_sha256`, no cabeçalho do laudo e no log JSON do worker.

Aceite: `python3 -m profanus scope --check scope.json` devolve o hash e os campos
obrigatórios; falta de `pdf_sha256` ou `window` = erro.

---

## F1 — banco e portões (1 dia)

- `db/migrations/0005_authorization.sql` (aditiva):
  - `assets`: `verified_channel text`, `verified_evidence jsonb`, `verified_ip inet`,
    `verification_expires_at timestamptz`;
  - tabela `authorizations` (org_id, asset_id, signed_by_name/role/doc/email,
    pdf_sha256, window_from, window_to, max_rps, methods text[], exclusions text[],
    created_at, revoked_at);
  - `runs`: `authorization_id uuid`, `scope_sha256 text`.
- `app/api/assets/[id]/verify/route.ts`: gravar canal, evidência bruta, IP resolvido e
  validade (TTL 7 dias); rejeitar wildcard TXT (`_profanus.<uuid>.<domain>` respondendo o token).
- `app/api/runs/route.ts`: antes do insert, dentro da transação de idempotência, recusar com
  409 `ownership_unproven` | `authorization_missing` | `authorization_expired` | `outside_scope`.
  Re-verificar a posse no disparo (ou exigir `verification_expires_at > now()`).
- Gate **ligado por padrão** desde 02/12/2026: só desliga com `PROFANUS_REQUIRE_AUTHORIZATION=0`
  (escape explícito, para teste/rollback). Na 1ª semana ficou atrás de `=1`; esquecer de
  ligar deixava qualquer domínio ser varrido e cobrado sem posse provada.

Aceite (novos testes em `app/tests/`):
1. ativo sem posse → `POST /api/runs` = 409 `ownership_unproven`;
2. posse vencida → 409 `ownership_expired`;
3. ativo com posse e autorização válidas → 201;
4. `tests/e2e.flow.test.ts` passa a provar a posse (ou marca explicitamente o caminho negado).

---

## F2 — motor com rastro (0,5 dia)

- `profanus/contract.py`: `Witness.at` (UTC ISO), `Witness.source_ip`, `Witness.response_sha256`.
- UA único: `Profanus/<versão> (+https://profanus.com.br/a/<token>)`, exportado de
  `contract.py` e importado por `witness.py:23`, `e3_classes.py:22`, `gates.py:23`
  (hoje: `0.1`, `0.2` e `profanus/0.1` — três nomes para o mesmo produto).
- `evidence` passa a registrar `at`, `source_ip` e `sha256` da resposta.

Aceite: `engine/tests/test_witness.py` — todo testemunho serializado tem `at`, `source_ip`
e `response_sha256`; dois runs produzem `at` distintos; UA idêntico em todos os módulos.

---

## F3 — escopo no caminho da execução (1 dia)

- worker (`worker/index.mjs`): monta `runDir/scope.json` a partir do join do run e passa
  `--scope runDir/scope.json` e `--run-id`.
- `profanus/cli.py`: aceita `--scope`; recusa se `now()` fora da janela, se `--rps` >
  `max_rps`, se `asset.value` ≠ `scope.asset.value`, ou se `ip_pinned` ≠ IP resolvido.
- recusa grava motivo no log do run (mesma linguagem de "Não testado").

Aceite: run fora da janela e run com asset divergente terminam antes do primeiro pedido,
com `scope_rejected` no log; run válido imprime `scope_sha256` no cabeçalho do laudo.

---

## F4 — laudo e assinatura (0,5 dia)

- `stages/e5_report.py` `_header(ctx)`: Autor (nome + PJ + CNPJ), Contrato, Autorização
  (quem assinou, cargo, data), Janela, Taxa máxima, `scope_sha256`, `run_id`, IP de origem.
- Assinatura do laudo na forma "Nome — <PJ>, CNPJ ...", com referência ao contrato.
- `PTAAS/docs/AUTORIZACAO.md`: modelo preenchível da carta (já especificado no chat).

Aceite: laudo de teste contém os 8 campos; `grep scope_sha256` no `.md` bate com o
`runs.scope_sha256`; teste de snapshot do cabeçalho.

---

## F5 — fronteira de dados / LGPD (1 dia)

- retenção: `evidence` e `runs` com política declarada (5 anos), job `scripts/purge.py`
  + comando no worker; `audit_log` 10 anos (autorizações).
- portal `/p/<token>`: validade, `noindex`, log de acesso.
- OAST: `interactsh` próprio (ou `OAST_SERVER` declarado no contrato); registrar domínio
  usado no laudo.
- `DPA` e página de privacidade listam subprocessadores (OAST, hospedagem, LLM).

Aceite: run antigo é purgado pelo job; token vencido devolve 410; laudo cita o servidor OAST.

---

## F6 — identificação (0,5 dia)

- rodapé com razão social, CNPJ e endereço (Decreto 7.962/2013 art. 2);
- `/termos` e `/privacidade`.

Aceite: smoke HTTP do `ci.sh` verifica a presença de CNPJ no HTML servido.

---

## F7 — gate mecânico (0,5 dia)

- `app/scripts/ci.sh`: adicionar `app/tests/ownership*`, `engine/tests/test_witness.py`,
  `python3 -m profanus bench` (falha se precision/recall < 1.0) e o snapshot do laudo.
- publicar o `scope_sha256` e o commit no `/api/healthz` (resolve o §1.2 da auditoria:
  produção ≠ repositório auditado).

Aceite: `bash app/scripts/ci.sh` verde; build divergente de produção reprova.

---

## Fora do código (em paralelo)

1. certificado ICP-Brasil A1 (ou gov.br) para assinar a carta;
2. contrato com anexo de escopo + declaração de poderes (advogado);
3. RC profissional;
4. PJ com CNPJ no laudo e no site.

## Ordem e esforço

F1 → F2 → F3 → F4 (semana 1, ~3 dias de código), F5 → F6 → F7 (semana 2, ~2 dias).
F0 é meia hora de conversa e destrava o resto.

Definição de pronto: nenhum pedido sai sem posse válida e autorização vigente; todo laudo
carrega o hash da autorização; todo run sabe quando, de onde e sob qual escopo aconteceu;
e o bench continua em 17/17.
