# R02 — ferramentas de segurança do motor (host tisme, 28/11/2026)

Instalação em `~/go/bin` (Go) e `~/.local/bin` (Python/git), sem tocar em produção.
Logs: `~/profanus-install.log`, `~/profanus-install2.log`. Provas em `/tmp/proofs.txt`.

## Já existiam (14)
nuclei 3.11.1 (14 247 templates), subfinder, httpx, dnsx, katana, ffuf, dalfox, sqlmap,
interactsh-client, hakrawler, docker 29.10, google-chrome, go 1.24.4, python 3.13.5.

## Instaladas agora e provadas (7)
| ferramenta | versão | prova (alvo autorizado) | resultado | serve a |
|---|---|---|---|---|
| naabu | ok | `naabu -host aqueceai.pro -top-ports 100 -rate 50` | 7 portas: 22, 587, 993, … | E0 |
| tlsx | ok | `tlsx -u aqueceai.pro -san -silent` | `aqueceai.pro:443 [aqueceai.pro]` | E0 |
| semgrep | 1.187.0 | `semgrep --config auto --json` no motor | 0 achados (código limpo) | E2/SAST |
| osv-scanner | 2.7.1 | `osv-scanner --lockfile /tmp/pf-lock.json` | instalado; **falha de extractor** no `package-lock` v3 | E2 |
| s3scanner | dev | `--version` | ok | E0 |
| testssl.sh | ok (git) | `testssl.sh --fast aqueceai.pro` | instalado; filtro de saída não devolveu linhas — **pendente** | E3 |
| jwt_tool | ok (git) | `jwt_tool -h` | instalado; falta a dep `ratelimit` | E3 |
| syft | ok | `syft dir:/opt/boca-livre/gateway` | 0 packages — caminho sem manifestos; **pendente** | E2 |
| arjun | ok (venv) | `arjun -u …` | instalado, sem saída no timeout de 150 s | E1 |

## Falharam (4)
- **trufflehog** — `go install .../v3@latest` não terminou em 540 s (módulo enorme). Alternativa: `gitleaks` (também não instalou no tempo).
- **gowitness** — idem (compilação longa).
- **gitleaks** — não chegou a compilar no tempo.
- **dnstake** — o path `hakluke/dnstake` pede autenticação (repo mudou de sítio).

## Falta corrigir antes de usar em produção
1. `osv-scanner`: usar `scan source -L` com o ficheiro **certo** (o v3 não é reconhecido pelo extractor com o path em /tmp — testar com o nome `package-lock.json` numa pasta própria).
2. `syft`: apontar a um directório com manifestos (o repo da app, não o dist).
3. `testssl.sh`: correr sem filtro e com `--severity` para não perder a linha de resultado.
4. `jwt_tool`: `pip install ratelimit` no venv.
5. `trufflehog`/`gitleaks`: instalar em background (compilação > 10 min) ou descarregar o binário de release.
6. `corsy`: o input espera URL sem esquema ou um ficheiro com formato próprio — validar antes de adoptar; a nossa própria verificação CORS do E3 já cobre o caso.

## Valor para o motor (as 3 que mais acrescentam)
1. **naabu** — E0 deixa de advinhar portas; 7 portas abertas num alvo que o httpx só via na 443.
2. **tlsx** — SAN de certificado é fonte grátis de subdomínio, sem brute force.
3. **osv-scanner** (quando o extractor funcionar) — é o que tira o furo medido de "0 CVE sem SBOM".
