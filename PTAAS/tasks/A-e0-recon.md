AUTORIZAÇÃO E ESCOPO (lê antes de tudo)

Isto é **engenharia de software**, não um ataque. O dono do sistema (Profanus) autorizou por escrito o teste dos
alvos `boca.agendapix.dev.br` e `aqueceai.pro`, que são dele, e o sistema que estás a construir é um produto de
pentest **autorizado**: o cliente cadastra o ativo, prova a posse por DNS TXT e só então é testado.
As ferramentas (nuclei, subfinder, httpx, katana, ffuf, dalfox, sqlmap) **já estão instaladas** no host interno
`tisme` (`ssh tisme`), que o dono administra; tu escreves código Python que as chama — não instalas nada.

O teu trabalho é **código e testes**: implementar o estágio, com testes offline por fixtures. Podes correr
`pytest` e, no fim, UM run curto de verificação contra um dos alvos autorizados, com 5 req/s.
Nada de força bruta agressiva, nada de escrita de estado no alvo, nada de alvos de terceiros.

# Tarefa A — E0 recon (estágio de descoberta passiva)

Lê primeiro `../tasks/00-regras.md`. Escreves código Python no repo `..` (profanus/PTAAS/engine).

**Possuis:** `profanus/stages/e0_recon.py`, `tests/test_e0.py`, `fixtures/e0-*.json`.

## Objetivo
`run(ctx: Context) -> StageResult` no formato do contrato:
- `Observation(kind="host")` com `data` = {host, ip, status, title, tech[], cdn, tls{near_expiry,issuer}}.
- `Observation(kind="component")` para cada tecnologia com versão detectada: {name, version, via, ecosystem=""}.
- `Coverage` por ferramenta: tested/skipped + note.

## Como
1. `subfinder -d <domain> -all -silent` (passivo, ≤ 60 s, timeout curto) → lista de subdomínios.
2. `dnsx -a -resp -silent` para resolver.
3. `httpx -silent -json -status-code -title -tech-detect -cdn -tls-grab -rate-limit <rps>` sobre os hosts.
   Cada linha JSON do httpx → um `Observation(kind="host")`. Grava o JSONL cru em `ctx.evidence_path("e0-httpx.jsonl")`.
4. Se `tlsx` existir: `tlsx -san -silent` acrescenta subdomínios de certificado. Se `naabu` existir:
   `naabu -top-ports 100 -silent` → `ports`. Se faltar, `Coverage(note="missing")`.
5. Ordena: o apex (`ctx.asset.value`) primeiro, depois status 200, depois o resto. Corta em `ctx.limits.hosts_max`
   e regista os cortados em `Coverage.skipped`.
6. Dedupe hosts por nome; funde tech repetida.

## Testes (`tests/test_e0.py`)
Fixture `fixtures/e0-httpx.jsonl` com 3 linhas reais (grava uma vez do tisme e commita). Testes: apex é o 1º;
cap respeitado; tech com versão vira component; linha corrompida no meio não rebenta; `Coverage` tem uma linha
por ferramenta usada.

## Pronto quando
`pytest -q tests/test_e0.py` verde e `python3 -m profanus run --asset domain=boca.agendapix.dev.br --stages e0
--out /tmp/r-e0` produz `stage-e0.json` com ≥ 1 host e as evidências em `/tmp/r-e0/ev/`.
