# R11 — CVEs do servidor, da stack e das ferramentas (28/11/2026)

Método: inventário real (`pacman -Q`, `node -e require`, `go version -m`, `npm audit`, `docker ps`,
`select version()`), depois cruzamento com NVD, advisories do fornecedor, GitHub e os *release notes*
oficiais. Cada linha diz o que está **verificado** com URL e o que não está.

Host: Omarchy, kernel `linux-omarchy 7.2.15-4`, glibc 2.44+r50, openssh 10.6p1-2, openssl 3.6.5-1,
systemd 262.1-1, docker 29.9.2, containerd 2.4.2, runc 1.5.2, nodejs 26.12.0, npm 12.2.1,
python 3.14.8, `pacman -Qu` = **0 atualizações pendentes** (o host está sincronizado com o repo).

## 1. O que está limpo (e porquê)

| componente | versão | estado | evidência |
|---|---|---|---|
| **PostgreSQL** (server, docker) | **16.16** | **limpo** — 16.16 é o minor de 12/11/2026 que corrige **52 CVEs** (incl. CVE-2026-6460 type-confusion RCE e CVE-2026-6638 SQLi em REFRESH PUBLICATION, ambos "before 16.14/16.16") | [VERIFICADO postgresql.org/about/news/…-3442, postgresql.org/support/security/CVE-2026-6638] |
| **OpenSSL** | **3.6.5** | **limpo** — o lote de 29/09/2026 (13 CVEs, incl. CVE-2026-84782 *High*, CWE-125) é todo "from 3.6.0 **before 3.6.5**"; os de 25/08/2026 pedem 3.6.4 | [VERIFICADO openssl-library.org/news/vulnerabilities-3.6] |
| **containerd** | **2.4.2** | **no limite** — CVE-2026-95839 (crash do daemon por digest malformado) corrigido **em 2.4.2**; não há margem | [VERIFICADO nvd.nist.gov/vuln/detail/CVE-2026-95839, 16/11/2026] |
| **Docker Engine** | **29.9.2** | **limpo** — CVE-2026-33997 (plugins privesc, fix 29.3.1), CVE-2026-41568 (fix 29.5.1), CVE-2026-17106 (go-archive path traversal, ago/2026) estão todos abaixo de 29.9.2 | [VERIFICADO nvd.nist.gov/vuln/detail/cve-2026-33997, NVD CVE-2026-41568] |
| **next / react** | 15.5.29 / 19.3.1 | **limpos** — fora do alcance de CVE-2025-29927 (middleware) e CVE-2025-55182 (RSC) | [VERIFICADO na R01, nextjs.org + react.dev] |
| **drizzle-orm / zod / argon2 / pg** | 0.45.4 / 4.6.7 / 2.2.2 / 8.23.1 | **limpos e no latest** — o CVE-2026-39356 do drizzle foi fechado na R09 com a subida para 0.45.4 | [VERIFICADO npm view + R09] |
| **ferramentas do motor** | nuclei 3.11.1, subfinder 2.17.0, httpx 1.12.0, naabu 2.7.0, katana 1.8.0, ffuf 2.3.0, semgrep 1.187.0 | **todas no latest** (confirmado por `go version -m` e pela API do GitHub) | [VERIFICADO api.github.com/repos/…/releases/latest] |

## 2. O que exige ação

| # | componente | versão nossa | alvo | o que corrige | risco real para nós |
|---|---|---|---|---|---|
| **1** | **Node.js** | **26.12.0** | **26.13.1** | release de **11/11/2026**: 16 CVEs, **7 high**, "a maioria no HTTP/2 e TLS" (inclui o Brotli OOB write CVE-2026-111497, "Node2Shell", corrigido já em 26.12) | **alto** se o Node falar HTTP/2; atrás do Caddy ele fala HTTP/1.1 → exposição reduzida, mas um *chunked*/TLS malformado ainda chega ao runtime. É a atualização nº1 |
| **2** | **systemd** | **262.1** | ≥ 262.2 | CVE-2026-15059 (**oomd**, path traversal → mata processos arbitrários), CVE-2026-15060 (**machined**), CVE-2026-16742 (**homed**, LPE) — todos locais | **médio**: qualquer utilizador/processo comprometido (ou um container a fugir) pode matar os nossos serviços. Não é remoto |
| **3** | **kernel** | **7.2.15-omarchy** | próximo stable do ramo 7.2/7.3 | família de LPEs de 2026 (CVE-2026-74580 "Vghost" em `vhost` → LPE + escape de VM, CVE-2026-98057/98116 LPEs) | **médio-alto** com docker: `vhost` só importa se usarmos VMs; mas LPE local vale para qualquer container que fuja. Fix-versions não confirmadas para 7.2.15 — **[NÃO VERIFICADO]** |
| **4** | **OpenSSH** | **10.6p1** | 10.6p2 | CVE-2026-123158 "**SSHole**" (auth bypass, CVSS 8.1, **KEV desde 09/11/2026**, já explorado) | **baixo no nosso caso**: o advisory diz "musl libc sem PAM"; nós somos glibc + PAM → não afetados. Mas 10.6p1→p2 é barato, e há mais dois (CVE-2026-106583 command injection em usernames, CVE-2026-106552 sftp) corrigidos **em** 10.6 → já cobertos |
| **5** | **dalfox** | 2.13.0 | 3.3.0 | major atrasada (parser de HTML/URL) | **baixo**: corre no tisme, contra dados de terceiros → parser é superfície. Atualizar quando houver janela |

Sem CVE conhecido encontrado (mas sem advisory dedicado): **glibc 2.44+r50**, **runc 1.5.2** (o
CVE-2026-41579 de julho/2026 tem fix-version não confirmada — **[NÃO VERIFICADO]**), **mariadb 8.0.46**
e **mysql:8.0** (imagens docker, tags flutuantes → fixar por digest).

## 3. npm audit (app)

```
total 4 · moderate 4 · high 0 · critical 0
esbuild, @esbuild-kit/core-utils, @esbuild-kit/esm-loader, drizzle-kit
```
Todos **de desenvolvimento** (o `esbuild` só serve o dev server; não vai para produção). Ficam
registados e não justificam downgrade. `next` está em 15.5.29 e o latest é **16.4.6** — é major,
não é CVE; fica para o plano de upgrade, não para a segurança.

## 4. Plano, por ordem

```bash
# 1. hoje, sem risco: o que já tem fix e é pacote normal
sudo pacman -Syu                      # 0 pendentes hoje; corre antes de cada release

# 2. Node 26.13.1 (o repo ainda serve 26.12.0): esperar o bump do Arch, ou
#    instalar fora do pacman num prefixo próprio e fixar no systemd:
#    node-v26.13.1-linux-x64 → /opt/node26 && Environment=PATH=/opt/node26/bin:...
node -v

# 3. OpenSSH 10.6p2 quando o Arch publicar (hoje repo=10.6p1)
ssh -V

# 4. fixar as imagens docker por digest (hoje as tags flutuam)
docker image inspect postgres:16 --format '{{index .RepoDigests 0}}'

# 5. vigiar: correr o cve-daily do secrag no tisme (risc.sqlite: 433k CVEs, KEV, EPSS)
ssh tisme 'systemctl --user list-timers | grep secrag'
```

## 5. O que este relatório NÃO prova

- Não validei CVE a CVE o kernel `7.2.15-omarchy` (é um kernel de distro, com patches próprios);
  a lista de LPEs de 2026 é longa e o mapeamento versão→fix exige o `git log` do `linux-omarchy`.
- Não corri um scanner de pacotes do host (o `nuclei` não vê CVEs de kernel; o `osv-scanner` vê
  dependências, não o sistema). O caminho certo é o `cve-scan` do secrag sobre o inventário de
  `pacman -Q`, que tem 3,3 M linhas de CPE — fica para a ronda seguinte.
- Nenhum destes CVEs foi **provado explorável** nesta máquina: são "afetado por versão", não
  "explorado". A prova de exploração é a ronda 16 (red team com ferramentas).
