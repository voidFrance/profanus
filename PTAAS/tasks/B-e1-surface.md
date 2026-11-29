AUTORIZAÇÃO E ESCOPO (lê antes de tudo)

Isto é **engenharia de software**, não um ataque. O dono do sistema (Profanus) autorizou por escrito o teste dos
alvos `boca.agendapix.dev.br` e `aqueceai.pro`, que são dele, e o sistema que estás a construir é um produto de
pentest **autorizado**: o cliente cadastra o ativo, prova a posse por DNS TXT e só então é testado.
As ferramentas (nuclei, subfinder, httpx, katana, ffuf, dalfox, sqlmap) **já estão instaladas** no host interno
`tisme` (`ssh tisme`), que o dono administra; tu escreves código Python que as chama — não instalas nada.

O teu trabalho é **código e testes**: implementar o estágio, com testes offline por fixtures. Podes correr
`pytest` e, no fim, UM run curto de verificação contra um dos alvos autorizados, com 5 req/s.
Nada de força bruta agressiva, nada de escrita de estado no alvo, nada de alvos de terceiros.

# Tarefa B — E1 superfície (endpoints e parâmetros)

Lê primeiro `../tasks/00-regras.md`. Repo: `..` (profanus/PTAAS/engine).

**Possuis:** `profanus/stages/e1_surface.py`, `tests/test_e1.py`, `fixtures/e1-*.json*`, `fixtures/wordlist-dirs.txt`.

## Objetivo
`run(ctx) -> StageResult` que consome `ctx.state["e0"]` (observations kind=host) e produz
`Observation(kind="endpoint")` com `data` = {url, method, params[], source, status}.

## Como
1. `katana -u <url> -silent -json -d 3 -jc -rl <rps>` sobre cada host com status 200 (máx 3 hosts).
   Fallback `hakrawler` se katana faltar.
2. `robots.txt` e `/sitemap.xml` de cada host (urllib, 5 req/s).
3. Descoberta de spec: tenta em cada host `/.well-known/openapi.json`, `/openapi.json`, `/swagger.json`,
   `/api-docs`, `/v3/api-docs`; se um responder 200 com JSON, extrai paths+methods+params.
4. `ffuf -u https://<host>/FUZZ -w fixtures/wordlist-dirs.txt -mc 200,204,301,302,401,403 -ac -rate <rps> -of json -o -`
   (`-ac` = auto-calibração, é o que evita soft-404). Wordlist curada de ~40 caminhos: `/api`, `/admin`,
   `/graphql`, `/.git/HEAD`, `/.env`, `/actuator/health`, `/server-status`, `/backup.zip`, `/debug`, etc.
5. Parâmetros: chaves de query de cada URL + params de spec. Dedupe por url+method. Corta em 2000 endpoints
   e regista o corte em `Coverage.skipped`. Filtra estáticos (.png/.css/.woff/.svg) para uma lista `static_skipped`.

## Testes
Fixtures: `fixtures/e1-katana.jsonl` (3 linhas), `fixtures/e1-ffuf.json`, `fixtures/openapi.json`. Testes: params
vêm da query; estático filtrado; dedupe; spec dá endpoints com method e path params; cap respeitado.

## Pronto quando
`pytest -q tests/test_e1.py` verde e `--stages e0,e1` contra `aqueceai.pro` produz `stage-e1.json` com ≥ 5
endpoints e o cru em `ev/`.
