AUTORIZAÇÃO E ESCOPO (lê antes de tudo)

Isto é **engenharia de software**, não um ataque. O dono do sistema (Profanus) autorizou por escrito o teste dos
alvos `boca.agendapix.dev.br` e `aqueceai.pro`, que são dele, e o sistema que estás a construir é um produto de
pentest **autorizado**: o cliente cadastra o ativo, prova a posse por DNS TXT e só então é testado.
As ferramentas (nuclei, subfinder, httpx, katana, ffuf, dalfox, sqlmap) **já estão instaladas** no host interno
`tisme` (`ssh tisme`), que o dono administra; tu escreves código Python que as chama — não instalas nada.

O teu trabalho é **código e testes**: implementar o estágio, com testes offline por fixtures. Podes correr
`pytest` e, no fim, UM run curto de verificação contra um dos alvos autorizados, com 5 req/s.
Nada de força bruta agressiva, nada de escrita de estado no alvo, nada de alvos de terceiros.

# Tarefa C — E2 vulnerabilidades conhecidas (CVE) com prova

Lê primeiro `../tasks/00-regras.md`. Repo: `..` (profanus/PTAAS/engine).

**Possuis:** `profanus/stages/e2_cve.py`, `tests/test_e2.py`, `fixtures/e2-*.json`, `fixtures/aliases.json`.

## Objetivo
`run(ctx)` que consome `ctx.state["e0"]` (components) e produz `Candidate` por CVE provável, com
`cve`, `cwe`, `cvss`, `confidence` (`proved` se houve template nuclei, `version` se só versão) e
`evidence` = {product_key, cpe_matched, fixed_version, epss, kev, template}.

## Como
1. **Aliases** (`fixtures/aliases.json`, ~40 produtos): nome detectado → {product_key, cpe_vendor, cpe_product}.
   Obrigatórios e testados: `apache`→`apache:http_server`, `nginx`→`nginx:nginx`, `php`→`php:php`,
   `openssh`→`openbsd:openssh`, `mysql`→`oracle:mysql`, `postgresql`→`postgresql:postgresql`,
   `express`→`expressjs:express`, `jquery`→`jquery:jquery`, `wordpress`→`wordpress:wordpress`,
   `openssl`→`openssl:openssl`, `tomcat`→`apache:tomcat`, `jenkins`→`jenkins:jenkins`,
   `grafana`→`grafana:grafana`, `gitlab`→`gitlab:gitlab`. Sem alias → **não inventa CVE**: Coverage
   `note="component without CPE"` (é o furo do `apache 2.4.58 = 0 CVEs`).
2. **Consulta** no tisme, por `sqlite3` (stdlib) sobre a base do secrag. Descobre os caminhos primeiro:
   `tisme.run("ls ~/secrag*/ ~/secrag/data 2>/dev/null; command -v cve-match; ls ~/go/bin/cve-match*")`.
   Bases: `cpe.sqlite` (produto/versão → CVE) e `risk.sqlite` (CVSS, CWE, KEV, EPSS, PoC). Se existir
   `cve-match.py`, usa-o e lê o TSV; senão SQL direto (SELECT com faixa de versão por `versionStartIncluding`/
   `versionEndExcluding`). 70–170 ms por componente é o esperado: não faças N² de queries.
3. **Prioridade**: KEV primeiro, depois EPSS desc, depois CVSS desc. Corta em 40 candidatos por componente.
4. **Prova**: para os 10 primeiros, `prova.sh <url>` / `nuclei -id <template>` no tisme. Exit **3 = sem template**
   → mantém `confidence="version"` (nunca apagas o achado, só baixas a confiança).
5. `fixed_version` sai do `osv.sqlite` quando houver.

## Testes
Fixtures: `fixtures/e2-components.json`, `fixtures/e2-cpe-rows.json`, `fixtures/e2-risk-rows.json`.
Testes: alias `apache` casa `http_server` e devolve CVE; `supabase` (sem alias) **não** gera CVE e gera Coverage;
ordenação KEV→EPSS→CVSS; versão fora da faixa é descartada; sem template → `confidence="version"`.

## Pronto quando
`pytest -q tests/test_e2.py` verde e `--stages e0,e2` contra `boca.agendapix.dev.br` (nginx+?) produz
`stage-e2.json` com candidatos e a tabela de quantos componentes ficaram sem CPE.
