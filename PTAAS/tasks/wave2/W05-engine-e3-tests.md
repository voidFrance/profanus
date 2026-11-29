# W05 — Engine E3: testes offline e fixtures

Lê `00-contrato.md`. Repo: `/home/teteu/profanus/PTAAS/engine`.

## Problema
`profanus/stages/e3_classes.py` (194 linhas: classes de injeção, JWT, IDOR, lógica) é a **única etapa sem teste**.
Os outros estágios têm `tests/test_e0..e2,e4,e5.py` e `test_pipeline_offline.py` verdes. Sem testes, E3 pode
regredir sem ninguém dar por isso, e o `gates.py` (7 portões anti-falso-positivo) não está exercitado.

## Possui
`tests/test_e3.py`, `fixtures/e3/**`.

## Entregas
1. Ler `profanus/stages/e3_classes.py`, `profanus/contract.py`, `profanus/gates.py` e um teste irmão
   (`tests/test_e2.py` ou `test_e4.py`) para copiar o estilo.
2. Fixtures gravadas em `fixtures/e3/` (respostas HTTP reais capturadas com o formato que `tisme.run` devolve,
   sem rede) cobrindo, no mínimo:
   - 2 achados confirmados de classes diferentes (ex.: IDOR/BOLA e JWT), com evidência;
   - 2 falsos-positivos que os portões de `gates.py` têm de rejeitar (ex.: reflexão sem execução, 500 genérico);
   - 1 alvo que devolve erro/timeout e não pode rebentar a etapa.
3. `tests/test_e3.py` offline: cada achado tem `evidence_path` existente e hash consistente; severidade e
   confiança dentro do contrato; `Coverage` com `note="missing"` quando a ferramenta falta; exceção interna vira
   `StageResult.errors`, nunca propaga.
4. Teste de mutação leve: desativar um portão em `gates.py` (monkeypatch) tem de fazer um teste falhar — prova
   que o teste morde.

## Aceitação
`cd engine && python3 -m pytest -q` verde, incluindo os testes novos; nenhum teste toca a rede (`--remote offline`);
tempo total < 10 s.

## Fora de âmbito
Editar `e3_classes.py` (só se um bug real for provado — e nesse caso documenta a linha), `gates.py`, `contract.py`.
