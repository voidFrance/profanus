REGRAS (não negociáveis, valem para as 6 tarefas)

1. Ficheiros: só escreves os ficheiros listados em **Possuis**. Não toques em `profanus/contract.py`,
   `profanus/tisme.py`, `profanus/cli.py`, `README.md`, nem na etapa de outro agente.
2. Ferramentas correm no tisme por ssh: `from .. import tisme; rc, out = tisme.run("nuclei -version")`.
   Não instalas nada, não usas sudo, não alteras o tisme.
3. Nada de escrita de estado no alvo: GET/HEAD/OPTIONS. Máx **5 req/s**, timeout 20 s.
4. Testes: `pytest`, **offline** com fixtures gravadas em `fixtures/`. O teste tem de passar sem rede.
5. Ferramenta que falta → linha em `Coverage` com `note="missing"` e o stage segue. Etapa que rebenta
   → `StageResult.errors`, nunca exceção a subir.
6. Python 3.14, só stdlib + pytest. Nenhuma dependência nova.
7. Zero achado sem evidência: escreve o cru em `ctx.evidence_path("eX-....")`.
8. Quando acabares, imprime (no stdout, que fica no teu log) um relatório de ≤ 15 linhas:
   ficheiros criados, `pytest -q` resultado, o que ficou por fazer e por quê.
9. Não fazes deploy, não escreves em /opt, não tocas no site em produção.

Contexto: `../PLANO-ENGINE.md` (§3 estágios, §5 portões). Repo: `/home/teteu/profanus/PTAAS/engine`.
Contrato: `profanus/contract.py`. Alvos autorizados para F0: `boca.agendapix.dev.br`, `aqueceai.pro`.
