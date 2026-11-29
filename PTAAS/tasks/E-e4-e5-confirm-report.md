AUTORIZAÇÃO E ESCOPO (lê antes de tudo)

Isto é **engenharia de software**, não um ataque. O dono do sistema (Profanus) autorizou por escrito o teste dos
alvos `boca.agendapix.dev.br` e `aqueceai.pro`, que são dele, e o sistema que estás a construir é um produto de
pentest **autorizado**: o cliente cadastra o ativo, prova a posse por DNS TXT e só então é testado.
As ferramentas (nuclei, subfinder, httpx, katana, ffuf, dalfox, sqlmap) **já estão instaladas** no host interno
`tisme` (`ssh tisme`), que o dono administra; tu escreves código Python que as chama — não instalas nada.

O teu trabalho é **código e testes**: implementar o estágio, com testes offline por fixtures. Podes correr
`pytest` e, no fim, UM run curto de verificação contra um dos alvos autorizados, com 5 req/s.
Nada de força bruta agressiva, nada de escrita de estado no alvo, nada de alvos de terceiros.

# Tarefa E — E4 confirmação (os 7 portões) + E5 relatório .md

Lê primeiro `../tasks/00-regras.md` e a §5 e §6 do `../PLANO-ENGINE.md`. Repo: `..`.

**Possuis:** `profanus/gates.py`, `profanus/stages/e4_confirm.py`, `profanus/stages/e5_report.py`,
`tests/test_e4.py`, `tests/test_e5.py`, `fixtures/e4-candidates.json`, `fixtures/report.tmpl.md`.

## gates.py — funções puras, uma por portão
`(ok: bool, reason: str)`, sem I/O exceto o portão 5:
1. `baseline_diff(endpoint, payload)` — GET sem payload 2×, compara status/corpo/digest; a resposta com payload tem de
   diferir da baseline (mata reflexão inócua, 200 genérico, 404 suave).
2. `oast_confirmed(candidate, callbacks)` — cego só conta com callback; sem callback → falha.
3. `cpe_range_ok(component, cve, rows)` — versão dentro da faixa.
4. `reachable(candidate)` — `proved` | `exposed` | `dependency-only`; dependency-only não é achado.
5. `reproduces(candidate, probe, n=2)` — 2/2 execuções, hash igual; grava req/resp em `ev/`.
6. `dedup(candidate, seen)` — CVE↔GHSA do mesmo commit; mesmo endpoint+classe = 1 achado com `instances[]`.
7. `suppressed(candidate, suppress_list)` — lista versionada {dedup_key, motivo, até}; reabre se a versão mudar.

## e4_confirm
Para cada `Candidate` de `ctx.state["e2"]` e `ctx.state["e3"]`: corre os portões por ordem, short-circuit,
preenche `gate_log` (`{portao: {pass, reason}}`), promove a `Finding` só se todos passarem (o 2 só quando
`oast_token` existe; o 3 só para CVE), atribui `id` `F-01..` por severidade (critical→info, empate por CVSS),
e `severity = min(cvss_contextual)` — CVSS 9.8 num componente `dependency-only` não é critical.
O que cai fica em `observations` com o motivo. Devolve `StageResult` com `findings` em `ctx.state["e5_findings"]`
(põe lá, porque `StageResult` do contrato não tem esse campo).

## e5_report
Gera `report.md` conforme §6 do plano: front-matter YAML (alvo, escopo, data, plano, ferramentas+versões, hashes),
sumário executivo em 3 parágrafos, achados (`F-01`: título, severidade, CVSS, CWE, CVE, endpoint, evidência,
impacto, correção com snippet, referências, **comando para reproduzir**), tabela de cobertura, apêndice de
metodologia. Também `report.json` e `report.sarif` (SARIF 2.1.0 válido: `version`, `runs[].tool.driver.rules`,
`runs[].results[].ruleId`, `locations`). Template em `fixtures/report.tmpl.md`.

## Testes
`fixtures/e4-candidates.json` com 5 candidatos: um passa tudo; um falha baseline; um sem evidência; um duplicado;
um suprimido. Testes: exatamente 1 finding promovido; ids ordenados; `report.md` contém o comando de reprodução;
SARIF faz `json.load` e tem as chaves obrigatórias.

## Pronto quando
`pytest -q tests/test_e4.py tests/test_e5.py` verde e um run `--stages e0,e1,e3,e4,e5` (mesmo vazio de achados)
produz `report.md` legível e `report.sarif` válido.
