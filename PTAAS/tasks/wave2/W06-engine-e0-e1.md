# W06 — Engine E0/E1 endurecidos (modo remoto)

Lê `00-contrato.md` e `../A-e0-recon.md` + `../B-e1-surface.md` (requisitos originais).
Repo: `/home/teteu/profanus/PTAAS/engine`.

## Problema
`e0_recon.py` (183 linhas) e `e1_surface.py` (248) só foram exercitados com fixtures. No modo `--remote tisme`
não há prova de: limite de 5 req/s, timeout de 20 s, apenas GET/HEAD/OPTIONS, contenção de erro, nem de que a
evidência crua fica em `ctx.evidence_path(...)` antes de qualquer achado. O `Coverage` pode estar a mentir.

## Possui
`profanus/stages/e0_recon.py`, `profanus/stages/e1_surface.py`, `tests/test_e0.py`, `tests/test_e1.py`,
`fixtures/e0/**`, `fixtures/e1/**`.

## Entregas
1. Auditoria dos dois estágios contra as regras: só leitura (GET/HEAD/OPTIONS), 5 req/s, timeout 20 s,
   `tisme.run` sempre com timeout, nenhuma exceção a subir, achado sem evidência proibido, ferramenta em falta
   vira linha `Coverage(note="missing")`.
2. Corrigir o que faltar **sem mudar o contrato público** (`run(ctx) -> StageResult`, chaves de `ctx.state`).
   Centralizar o ritmo num único ponto (token bucket) em vez de `sleep` espalhado.
3. Testes: um duplo de `tisme.run` que conta chamadas e mede o intervalo entre elas (prova >= 200 ms), simula
   timeout (devolve rc≠0/stderr), e devolve HTML hostil (1 MB, sem `</html>`), garantindo contenção e evidência.
4. Relatório de paridade: para cada ferramenta de `cli.TOOLS` usada por E0/E1, o que acontece com fixture,
   sem fixture e com ferramenta ausente.

## Aceitação
`python3 -m pytest -q` verde; nenhum teste faz rede; os dois estágios correm em `--remote offline` de ponta a
ponta (`python3 -m profanus run --asset domain=example.test --stages e0,e1 --out /tmp/e01`).

## Fora de âmbito
`tisme.py`, `sandbox.py`, `gates.py`, `contract.py`, `cli.py` (lê e obedece).
