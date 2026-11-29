# profanus engine (F0)

Motor de pentest do Profanus PTaaS. Plano: `../PLANO-ENGINE.md` e, para a varredura
completa, `../docs/PLAN-SCAN-COMPLETO.md`.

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
