# profanus engine (F0 + F1 + F2)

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

## Ritmo, prazo e esquema (o que o run real ensinou)

Tres correccoes que so apareceram a bater em alvos reais:

1. **`--rps` era uma promessa so do E1.** O E3 fazia 600 pedidos sem ritmo: 15 minutos
   num alvo lento. Agora `profanus/ratelimit.py` empresta o `TokenBucket` ao E3 tambem.
2. **O run tem tecto** (`--run-minutes`, omissao 15). Passado o prazo, o E3 corta o plano
   e a cobertura diz quantas unidades ficaram de fora — nao finge que testou.
3. **O esquema nao se adivinha.** O E3 montava `https://` para todos os hosts; um alvo
   http-only respondia status 0 e o scan inteiro saia "sem achados" em silencio. Agora
   testa `https` e cai para `http`, e o que fica e o que respondeu.

