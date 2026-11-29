AUTORIZAÇÃO E ESCOPO (lê antes de tudo)

Isto é **engenharia de software**, não um ataque. O dono do sistema (Profanus) autorizou por escrito o teste dos
alvos `boca.agendapix.dev.br` e `aqueceai.pro`, que são dele, e o sistema que estás a construir é um produto de
pentest **autorizado**: o cliente cadastra o ativo, prova a posse por DNS TXT e só então é testado.
As ferramentas (nuclei, subfinder, httpx, katana, ffuf, dalfox, sqlmap) **já estão instaladas** no host interno
`tisme` (`ssh tisme`), que o dono administra; tu escreves código Python que as chama — não instalas nada.

O teu trabalho é **código e testes**: implementar o estágio, com testes offline por fixtures. Podes correr
`pytest` e, no fim, UM run curto de verificação contra um dos alvos autorizados, com 5 req/s.
Nada de força bruta agressiva, nada de escrita de estado no alvo, nada de alvos de terceiros.

# Tarefa D — E3 classes de falha (CWE) com payload

Lê primeiro `../tasks/00-regras.md`. Repo: `..` (profanus/PTAAS/engine).

**Possuis:** `profanus/stages/e3_classes.py`, `tests/test_e3.py`, `fixtures/e3-*.json*`.

## Objetivo
`run(ctx)` que consome `ctx.state["e0"]` (hosts) e `ctx.state["e1"]` (endpoints) e produz `Candidate`
com `cwe`, `endpoint`, `payload`, `evidence` (ficheiro com request/response).

## Como (cada bloco é independente; o que faltar vira Coverage)
1. **nuclei**: `nuclei -u <url> -json -severity critical,high,medium -tags cves,xss,sqli,ssrf,lfi,redirect,takeover,exposure,headers,tls,jwt -rl <rps> -timeout 20 -retries 1`.
   Usa `info.classification.cwe-id` e `cve-id` da própria linha JSON (não inventes mapa).
2. **XSS**: `dalfox url "<url>" --format json --skip-bav` só em endpoints com params (máx 20).
3. **SQLi**: `sqlmap -u "<url>" --batch --level 1 --risk 1 --smart --output-dir <ctx.workdir>` só em endpoints com
   params que pareçam ids/busca (máx 5). Uma instância de cada vez (é lento).
4. **Headers/TLS/CORS/cookies** (python puro, `urllib`): HSTS ausente/curto, CSP ausente ou com `unsafe-inline`,
   `X-Content-Type-Options`, `X-Frame-Options`/frame-ancestors, `Referrer-Policy`, cookies sem `Secure`/`HttpOnly`/`SameSite`,
   `Access-Control-Allow-Origin: *` **com** `Allow-Credentials: true` (envia `Origin: https://evil.example`),
   `Server`/`X-Powered-By` a revelar versão. Cada um é um Candidate com CWE própria (CWE-319, CWE-693, CWE-1021,
   CWE-614, CWE-942, CWE-200). Severidade **medium/low**, nunca critical.
5. **JWT**: se vires um JWT em cookie/header, testa `alg=none` e assinatura HMAC com segredo comum (3 segredos).
6. **SSRF/XXE cego**: usa o OAST do nuclei (tags ssrf/xxe) e grava o token em `Candidate.oast_token`.
7. **Segredos**: `trufflehog filesystem` sobre os `.js` descarregados em E1 (máx 20 ficheiros) — só se trufflehog existir.

## Testes
Fixtures: `fixtures/e3-nuclei.jsonl` (2 achados), `fixtures/e3-headers.json` (2 conjuntos de headers + `expected`).
Testes: nuclei → CWE/CVE mapeados do JSON; headers ruins → candidates certos com severidade ≤ medium;
headers bons → zero candidate (**falso positivo é bug**); endpoint sem params não vai a dalfox.

## Pronto quando
`pytest -q tests/test_e3.py` verde e `--stages e0,e1,e3` contra `aqueceai.pro` produz `stage-e3.json` com
o bloco de headers a funcionar mesmo sem rede para as ferramentas externas.
