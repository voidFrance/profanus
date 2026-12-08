# profanus engine (F0 + F1 + F2 + F3)

Motor de pentest do Profanus PTaaS. Plano: `../PLANO-ENGINE.md` e, para a varredura
completa, `../docs/PLAN-SCAN-COMPLETO.md`.

## O que mudou no F1 (injecção)

O F0 provava cabeçalhos e redirects. O F1 ataca parâmetros com marcador, e cada classe
traz a sua prova:

- **`profanus/oast.py`** — uma sessão `interactsh-client` no tisme por run, com **token
  por unidade** (`pf<hex>.<sessão>`). A prova de um SSRF/CMDi cego é o call-back; o E4
  reexecuta o pedido e exige que o **contador suba** (um hit antigo não prova nada).
- **`profanus/probes.py`** — oito sondas: `xss` (reflexão verbatim, **só no contexto em
  que executa**: html/attr/script), `sqli` (erro, booleana, tempo), `ssti`, `lfi`,
  `crlf`, `ssrf`, `cmdi`. Nenhuma devolve achado sem os quatro elementos: pedido,
  agulha, pedido irmão que difere, controlo que falha.
- **`witness.py`** ganhou `compare` (o pedido irmão) e `baseline_url`, `elapsed` na
  resposta, e os verificadores `verbatim`, `error_signature`, `bool_diff`, `time_delta`,
  `oast_hit`, `len_lt`.
- **`plan.py`** emite as unidades de injecção com tecto por classe e perfil; com
  `units_max`, o orçamento reparte-se pelas classes (round-robin) em vez de gastar tudo
  numa — a matriz de cobertura depende disso.
- **`tests/lab.py`** — um alvo de laboratório em processo (uma rota por falha, mais
  `/bom`, o alvo limpo). `tests/test_probes.py` mede cada sonda; `tests/test_funnel_lab.py`
  corre **E3→E4 de ponta a ponta** e exige: as oito classes provadas e zero achados
  contra `/bom`.

## O que mudou no F2 (acesso)

O F1 prova injecção num parâmetro. O F2 prova **quem** faz o quê — e para isso precisa de
contas, de um marcador por conta, e de um controlo que o F1 não tinha: a mesma conta a
pedir o próprio recurso.

- **`profanus/access.py`** — o intake (`--accounts`, um JSON). Contas com login POST e
  `capture` (`cookie`, `json:token`, `header:x-auth`), `id` próprio, papel, e um **marcador**
  (regex sobre a página da própria conta). Superfície declarada: `surface.idor`, `.admin`,
  `.graphql`, `.reset`, `.login`, `.post` (+ `admin_marker`).
- **O transporte** (`witness.http_full`) passou a aceitar `headers`, `method` e `body`: sem
  Cookie, sem Bearer e sem POST nenhuma classe de acesso era provável. Os `Set-Cookie`
  repetidos (sessão **e** csrf) deixaram de se perder no caminho.
- **`profanus/access_probes.py`** — dez classes com testemunho: `idor`, `bfla`, `bypass403`,
  `jwt`, `csrf`, `graphql`, `massassign`, `reset`, `ratelimit`, `enum`. Cada uma declara a
  sua pré-condição (`ready`), e o relatório diz *Não testado: precisa de 2 contas com
  marcador* em vez de *Passou*.
- **`profanus/stages/e3b_access.py`** — etapa própria (o E3 conta por endpoint/param; o E3b
  conta por conta e superfície). `plan.merge_rows` só lhe deixa reescrever as suas linhas.
- **`tests/lab2.py`** — a app de duas contas, com uma falha por classe, **e a mesma app
  curada** (`hardened=True`): é o `/bom` do F2. `tests/test_access.py` exige que as dez
  classes mordam, que cada testemunho reexecute (2/2 com controlo 0/2), que a app curada
  dê zero, e que o funil E3b→E4 prove IDOR e BFLA com as instâncias listadas.

Os dois controlos que o F2 aprendeu por medição: no bypass de 403, o **cabeçalho do truque
não vai no controlo** (senão o controlo passa por construção); no mass assignment, o
controlo é o perfil de **outra** conta (o segundo POST já encontrava o valor que o primeiro
tinha gravado).

## O que mudou no F3 (browser e retoma)

O F1 prova o XSS que vem no HTML do servidor. O F3 prova o que só existe depois de o
JavaScript correr — e para isso a prova deixa de ser um pedido e passa a ser um CALL-BACK.

- **`profanus/browser.py`** — Chromium headless (`google-chrome`/`chromium`), local ou no
  tisme por ssh (`PROFANUS_CHROME=local|tisme`). Cada chamada cria o seu `--user-data-dir` e
  mata o que criou (processo, grupo e pasta) — um Chromium órfão come um núcleo para sempre.
- **`profanus/stages/e3c_browser.py`** — a classe `domxss`: análise estática (fonte +
  sink) → injecção no `#` ou no parâmetro que o JS lê → **call-back OAST** → controlo no
  mesmo payload num parâmetro que a página não lê. Sem call-back não há achado.
- **`witness.verify(..., driver=)`** — o E4 reexecuta um testemunho `kind="browser"` num
  browser, não com `urllib` (que não corre JavaScript). O E4 passa `ctx.state["browser"]`.
- **`tests/lab3.py`** — a app onde o XSS só existe depois do JS (`/dom`, `/search`, `/safe`,
  `/hit`). `tests/test_browser.py` prova o achado (2/2, controlo 0/2) e que a página com a
  mesma fonte e sem sink não dá nada.
- **`--resume`** — cada etapa concluída fica em `progress/<etapa>.pkl` com uma impressão
  digital (alvo, perfil, contas); uma segunda corrida reaproveita o prefixo feito.
  `tests/test_checkpoint.py` conta as chamadas a `cli._load`: uma etapa paga não se repete.

A etapa é opt-in (um browser por página custa): `--stages e0,e1,e3,e3c,e4,e5`.

## O que mudou no F4 (métricas)

Um motor que não se mede não sabe se melhorou. O F4 dá-lhe um alvo com rótulo e um portão.

- **`profanus/bench.py`** — corre o funil contra `lab-injection` (8 falhas + `/bom`),
  `lab2-access` (10 falhas) e `lab2-hardened` (a app curada) e conta TP/FP/FN por classe.
  A higiene (cabeçalhos/cookies/CORS) fica fora do âmbito e é listada, não contada.
  `python3 -m profanus bench --out /tmp/b`.
- **Medido:** tp=19, fp=0, fn=0 — precision 1,0 / recall 1,0, 17/17 classes plantadas.
- **`tests/corpus/rules.json`** — as 33 regras do `RESEARCH-ANTI-FP.md` como fixtures: 12
  executáveis, 18 com a lacuna escrita (r05, r20, …). `baseline.json` fixa o contrato:
  `corpus_fp_allowed: 1` (só r24), precision/recall mínimos 1,0.
  `tests/test_corpus.py` e `tests/test_bench.py` são o portão: um merge que suba FP, desça
  precision/recall ou promova achado sem `witness` falha.
- **No relatório** — `report.md` tem a secção `## Métricas` e o `run.json` o campo `metrics`
  (`Run.metrics`): achados por severidade, testemunhos OK/total, classes cobertas, achados
  com evidência e o que ficou **n/d** (n/d ≠ 0).
- **Modos do laudo** — o padrão é `cliente`: cada achado abre com causa provável, impacto de
  negócio, ação para o desenvolvimento e critério de validação; métricas, metodologia e
  evidências ficam recolhidas em `<details>`. `PROFANUS_REPORT_MODE=dev` (ou
  `PROFANUS_ENV=development`/`NODE_ENV=development`) volta ao formato técnico completo,
  com diagnóstico, ATT&CK/Sigma/NIST, requisição e reprodução à vista. O modo explícito
  `PROFANUS_REPORT_MODE=cliente` vence o `NODE_ENV`; `report.json`/`report.sarif` levam
  `modo` e o guia por achado.

## O que mudou no F5 (o explorador)

O motor testa o que a matriz manda. O explorador olha para o que **ficou de fora** e encadeia:
o passo 2 que só existe depois de ler o passo 1, o campo que só faz sentido com o token da
quota, o fluxo que a matriz não tem onde testar.

- **`profanus/agent.py`** — o laço: uma acção por turno em JSON (`http`, `browser`,
  `propose`, `done`), orçamento de passos/chamadas/segundos, uma segunda chance para uma
  resposta inválida, e a ferramenta que rebenta não mata o laço. Adaptadores: `NodecodeRPC`
  (real, **sem chave** — `nodecode rpc`, o texto vem em `turn.assistant_message_completed`),
  `OpenAIChat` (env `PROFANUS_LLM_*`) e `ScriptedLLM`/`CallableLLM` para os testes.
- **`profanus/stages/e3e_agent.py`** — etapa opt-in (`--stages ...,e3e,...`): dá ao modelo o
  que o funil sabe (endpoints, contas, achados, o que ficou **não testado**) e as duas
  ferramentas; converte as propostas em `Candidate` com `proof="witness"`.
- **O E4 decide, como sempre.** `tests/test_f5_lab.py` prova as duas metades: uma proposta
  verdadeira promove-se; uma **alucinada** (um `expect` que não se verifica) cai. É a
  diferença entre um agente e um gerador de relatórios.
- **Medido com o modelo real**: 29 s, 8 passos, 7 chamadas, 1 proposta, e o E4 provou-a
  (2/2 com controlo 0/2).
- **O 429 da chave gratuita** (30 pedidos por minuto): um orçamento largo passa-o, e sem
  espera um 429 no passo 12 deitava fora o trabalho todo. O adaptador espera (10 s por
  omissão) e repete **uma** vez; qualquer outra falha continua fatal. O parser das frames
  (`turn.assistant_message_completed` vs `turn.completed`) e o 429 têm teste próprio com um
  executável `nodecode` falso em disco — sem rede, e a cair no teste se a forma das frames
  mudar em vez de no meio de um pentest.

Sem LLM na máquina (nem `nodecode`, nem `PROFANUS_LLM_KEY`) a etapa diz "sem LLM
configurado" na cobertura e o scan segue — não inventa um explorador.

## O que mudou no F0

O E3 antigo testava três URLs (`urls[:3]`) e os portões de confirmação liam um ficheiro
de evidência. Agora:

- **`profanus/witness.py`** — o `Witness`: o pedido exacto, o que tem de ser verdade na
  resposta, e o **pedido de controlo** que tem de falhar. `verify()` reexecuta os dois
  (2/2 e 0/2) e devolve `Verdict`. É o portão, o bloco "Reproduzir" do relatório e o
  teste de regressão — o mesmo objecto.
- **`profanus/plan.py`** (E1.5) — o que o E1 descobriu vira trabalho: uma `AttackUnit`
  por (endpoint, param, classe), com pontuação e orçamento por perfil
  (`quick|standard|deep`), e a **matriz de cobertura** por classe.
- **E3** executa o plano (reflexão por parâmetro, open redirect nos params de destino,
  cabeçalhos/CORS/cookies com testemunho) e já não escolhe três URLs.
- **E4** corre o portão `witness` antes de tudo: um achado que declara prova por
  testemunho e não a traz é cortado; um que a traz é reexecutado contra o alvo.
- **E5** imprime a cobertura por classe (*Testado / N/A / Não testado*), a linha
  **Prova** de cada achado e o `curl` do testemunho.
- **Dedup por causa**: o mesmo problema em cinco hosts é um achado com cinco
  instâncias, não cinco achados.

## Mapa

- `profanus/contract.py` — **o contrato**. Tudo o que cruza fronteira de etapa está aqui,
  incluindo a prova: `Witness`, `Verdict`, `AttackUnit`, `CoverageRow` e
  `write_evidence()` (grava dentro do run e devolve `sha256`).
- `profanus/tisme.py` — as ferramentas correm no `tisme` por ssh. Com `--remote fixtures`
  (omissão) lê as gravações de `fixtures/offline/`, sem rede e sem ssh.
- `profanus/sandbox.py` — HTTP/probe determinísticos do modo offline (`ctx.state["http"]`,
  `["http_full"]`, `["probe"]`). Em run real, o CLI põe lá o `http_full` verdadeiro (sem
  seguir redirects: o `Location` é a prova).
- `profanus/cli.py` — `python3 -m profanus run --asset domain=x --stages e0,e1 --out /tmp/r1`.
- `profanus/stages/e0..e5` — uma etapa por ficheiro, sem imports entre etapas.
- `tests/` — pytest offline (fixtures gravadas), incl. `test_witness.py`, `test_plan.py` e
  `test_e3_witness.py` (o alvo muda de comportamento → o achado cai no replay).

## Comandos

```bash
# demo offline, seis fases, determinística
cd engine
python3 -m profanus run --asset domain=exemplo.pt --stages e0,e1,e2,e3,e4,e5 --out /tmp/r1

# contra o host real (só quando pedido)
python3 -m profanus run --asset domain=exemplo.pt --remote tisme --profile standard --out /tmp/r-live

# acesso (F2): duas contas, papeis e superficie num JSON
python3 -m profanus run --asset domain=app.cliente.pt --remote tisme \
  --accounts ../docs/accounts.example.json --stages e0,e1,e3,e3b,e4,e5 --out /tmp/r-acesso

# testes (sem rede)
cd .. && python3 -m pytest engine/tests -q
```

Cada run escreve `run.json`, `stage-eN.json`, `report.{md,json,sarif}`, `evidence.json`
(manifesto com caminho, bytes e `sha256`) e `ev/e3-plan.jsonl` (o plano do ataque).

## Regras

1. **Um achado só existe quando o seu testemunho volta a passar** (2/2) e o controlo falha
   (0/2). Sem controlo negativo, comparar duas respostas não prova nada.
2. **A severidade é travada ao tipo de prova**: versão/banner (Low), template, testemunho.
3. Zero achado sem evidência guardada dentro do run (`ctx.evidence_path`).
4. Etapa que falha vira `errors` + `Coverage`, nunca excepção.
5. Nada de escrita de estado no alvo: GET/HEAD/OPTIONS. POST só em endpoint de teste local.
6. 5 req/s por omissão; timeout 20 s; run ≤ 15 min; orçamento de unidades por perfil.
7. Nenhum stage importa outro stage: comunicam por `ctx.state`.
8. **Uma classe não testada nunca aparece como limpa**: o relatório diz *Não testado*.

## Base de conhecimento (profanus-kb)

O relatório não é só o que o motor provou: cada achado é cruzado com o grafo `profanus-kb`
(`~/Projects/profanus-kb/graph.json`, ~13,4 mil nós) por `profanus/kb.py`.

- **Correção**: mitigações do CWE (do XML do CWE) quando o motor não tem texto próprio.
- **Exploração (ATT&CK)**: técnica que explora a fraqueza (CWE→CAPEC→técnica, e a ponte
  inferida CWE→T1190 para as fraquezas de aplicação web).
- **Detecção (blue team)**: regras Sigma e estratégia de detecção do ATT&CK, com o canal de
  log que precisa existir para o cliente ver o ataque.
- **Controles**: NIST 800-53 e contramedida D3FEND na cadeia da técnica.

A KB é **opcional**: o caminho vem de `PROFANUS_KB` (o `graph.json` ou a pasta do repo) e,
na falta do ficheiro, o relatório sai exatamente como antes (coberto por `tests/test_kb.py`).
Para consultar o grafo à mão: `python3 -m profanus.kb CWE-79` (ou `CVE-…`, `T1190`, `--info`).
As pontes inferidas (GTFOBins→ATT&CK, D3FEND→ATT&CK, CWE→T1190, Sigma de log web→T1190) estão
marcadas no grafo e nomeadas no README do profanus-kb.

## Ritmo, prazo e esquema (o que o run real ensinou)

Tres correccoes que so apareceram a bater em alvos reais:

1. **`--rps` era uma promessa so do E1.** O E3 fazia 600 pedidos sem ritmo: 15 minutos
   num alvo lento. Agora `profanus/ratelimit.py` empresta o `TokenBucket` ao E3 tambem.
2. **O run tem tecto** (`--run-minutes`, omissao 15). Passado o prazo, o E3 corta o plano
   e a cobertura diz quantas unidades ficaram de fora — nao finge que testou.
3. **O esquema nao se adivinha.** O E3 montava `https://` para todos os hosts; um alvo
   http-only respondia status 0 e o scan inteiro saia "sem achados" em silencio. Agora
   testa `https` e cai para `http`, e o que fica e o que respondeu.

