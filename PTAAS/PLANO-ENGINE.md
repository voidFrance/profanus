# Profanus PTaaS — o motor: plano concreto

28/11/2026. Complementa `PLANO-DESIGN.md` (superfície) e substitui a parte de "motor" do
`implementation_plan.md` do agy, que tinha UI e inscrição mas **não tinha motor de testes**.
Ferramentas verificadas por `ev/pentest-tools.md`; ativos reais medidos no tisme.

## 1. O fluxo do cliente (o que o produto é)

1. **Conta + organização.**
2. **Cadastra o ativo**: domínio/IP e, opcional e decisivo, repo (GitHub App) ou imagem/SBOM.
3. **Prova posse** (DNS TXT, `/.well-known/profanus.txt`, meta tag ou e-mail no domínio). Sem posse
   não há varredura — é o que faz o teste ser legal e o que permite ir agressivo.
4. **Compra o plano** (Pix) → recebe créditos, escopo (nº de hosts, cadência, janela) e SLA.
5. **Inicia o run** e acompanha ao vivo: fases, contadores, telemetria (SSE).
6. **Lê achado por achado**: severidade, CWE, CVE, endpoint, evidência (req/resp), correção,
   versão fixa, confiança (`provado` / `por versão`).
7. **Baixa o `.md`** (AI-ready), JSON e SARIF (CI), e pode empurrar ticket por webhook.

## 2. Arquitetura

- **Web**: Next.js (App Router) + TS + Tailwind v4; server actions para tudo que escreve.
- **Motor**: **Python** (o que já existe é Python: `cve-match.py`, `pentest.py`, `prova.sh`,
  secrag), worker FastAPI + fila. Roda no **tisme** (tem as ferramentas e a Tailscale).
- **Fila/estado**: Postgres + **pgmq** (fila no próprio banco; menos infra que Redis).
  Job = `run_id`; cada tarefa é idempotente e retomável.
- **Isolamento**: 1 container por run (limite de CPU/mem, rede, tmpfs), morre com o run.
- **Artefatos**: MinIO/S3 — req/resp, screenshots, SBOM, JSONL cru de cada ferramenta.
- **Credenciais do cliente** (para IDOR/BOLA): AES-256-GCM, só o worker decripta, nunca no log.

## 3. Pipeline em 6 estágios (e o que cada um entrega)

| | Estágio | Ferramentas | Produz |
|---|---|---|---|
| E0 | Recon passivo | subfinder, dnsx, httpx (title, tech, CDN, TLS), robots/sitemap | inventário de hosts + stack |
| E1 | Superfície | katana, hakrawler, ffuf (wordlist calibrada), OpenAPI se existir | endpoints + parâmetros |
| E2 | CVE conhecida | syft/osv-scanner (SBOM) → cpe.sqlite/osv.sqlite; senão fingerprint → CPE com faixa → `cve-match.py` → KEV/EPSS/CVSS/PoC → `prova.sh` (nuclei) | CVEs candidatas, priorizadas e provadas |
| E3 | Classe de falha (CWE) | nuclei (+dalfox, sqlmap, SSTI/LFI/open-redirect), interactsh (SSRF/XXE cego), testes de authz/authn próprios (2 contas), headers/TLS/cookies/CORS, trufflehog nos bundles | achados por classe, com payload |
| E4 | **Confirmação** | re-execução, baseline, OAST, dedup, severidade contextual | achados com evidência e confiança |
| E5 | Relatório | template versionado | `.md`, JSON, SARIF, sumário |

Regra: nenhuma fase segura o run. Ferramenta que falha vira linha na tabela de cobertura, não
exceção — o cliente recebe o que foi testado e o que não.

## 4. Ferramentas — o que já está no tisme e o que falta

**Já instalado** (`~/go/bin`): nuclei v3.11.1 com **14 247 templates** (11 836 http),
subfinder, httpx, dnsx, katana, ffuf, dalfox, interactsh-client, hakrawler, sqlmap,
google-chrome (headless), go, docker.

**Falta, por estágio** — todas OSS e leves:
- **E0**: `naabu` (portas), `tlsx` (certificados/SAN — fonte grátis de subdomínio), `alterx`.
- **E2**: `syft` + `osv-scanner` (SBOM de imagem/repo — é o que tira o furo do "0 CVE sem SBOM"),
  `trivy` opcional só para imagem.
- **E3**: `trufflehog` (segredos em repo e bundles), `jwt_tool`/`pyjwt` (alg=none, kid, HMAC fraco),
  `testssl.sh` (TLS fundo), `semgrep` (SAST se houver repo), `nikto/wpscan` só se a stack pedir.
- **E4**: nada novo — é código nosso (portões do §5).

**Não usar em produção**: masscan (rate), `nuclei -tags fuzz` indiscriminado (ruído e carga),
qualquer ferramenta com `--force` de escrita (o cliente não autorizou mudança de estado).

## 5. Anti-falso-positivo — os 7 portões

1. **Baseline**: 2 requisições sem payload ao mesmo endpoint; a descoberta tem de **diferir** do
   baseline (mata reflexão inócua, 200 genérico, 404 suave).
2. **OAST para cego**: SSRF/XXE/RCE cega só conta com callback no interactsh, token único por achado.
3. **Faixa CPE + mapa de aliases**: `apache` → `http_server`, etc. (mapa de 150). Sem produto no
   mapa → `INFO: componente sem CPE`, **nunca** CVE inventada.
4. **Alcançabilidade**: CVE só é achado se (a) o template provou, ou (b) o componente está no
   caminho de execução exposto, ou (c) o serviço está na rede e a CVE é pré-auth. Senão: informativo,
   com versão fixa.
5. **Reprodutibilidade**: 2/2 execuções + evidência guardada (req, resp, hash). O que não reproduz
   vai para "observações", não para achados.
6. **Dedup**: CVE e GHSA do mesmo commit; mesmo endpoint + mesma classe = 1 achado com N instâncias.
7. **Supressão versionada**: FP confirmado pelo cliente tem motivo e prazo; reabre se a versão mudar.

Mais duas regras de honestidade:
- **severidade = min(CVSS, contexto)**; CVSS 9.8 num componente não exposto não é CRITICAL na tela.
- **confiança sempre visível** (`provado` vs `por versão`), e a **cobertura** no relatório.

Furo medido que o plano assume em voz alta: só **6,2% das CVEs** dos 15 produtos mais comuns têm
template nuclei. Promessa correta: "as provadas + as de versão com fix conhecido", não "todas".

## 6. O `.md` que o cliente recebe

Front-matter (alvo, escopo, data, plano, ferramentas+versões, hashes) · sumário executivo (3
parágrafos: o que atacar primeiro) · achados (`F-01`: título, severidade, CVSS, CWE, CVE, endpoint,
evidência, impacto, correção com snippet, referência) · **comando para reproduzir** · tabela de
cobertura (testado / não testado / por quê) · apêndice de metodologia · "não achados" relevantes.
Template versionado: o cliente vê sempre o mesmo vocabulário.

## 7. Planos, limites, kill switch

- Planos: **Scan** (1 ativo, 1 run/mês), **Growth** (10 ativos, semanal), **PTaaS** (contínuo, SLA,
  relatório assinado). Preço 100% server-side; créditos por run; piso por host.
- Limites duros: req/s, hosts/run, tempo de run, concorrência por conta.
- **Kill switch** por conta e global; janela horária; aborta e reporta o parcial.
- Termos: só ativos com posse verificada; log de tudo (auditável) com retenção declarada.

## 8. Observabilidade e custo

`run → fase → tarefa` em tabela de estado; tempo e erro por ferramenta; % de achados que morre em
cada portão (a métrica de qualidade do motor); **custo por run em CPU-minutos**; FP por cliente.
Esses números é que dizem se o motor está bom.

## 9. Roadmap

- **F0 (2–3 dias)** motor sem UI: pipeline E0–E5 numa CLI contra 3 sites reais; medir FP e custo.
- **F1 (1 semana)** worker + pgmq + Postgres + geração do `.md`.
- **F2 (1 semana)** UI: cadastro, ativo, posse, plano, run ao vivo, achados.
- **F3 (1 semana)** portões em produção, supressão, SARIF, webhook, agendamento.
- **F4** contínuo: diff entre runs, tendência, SLA, relatório assinado.

## 10. Aceitação (números)

3 alvos reais → zero achado sem evidência; **FP ≤ 5%** numa amostra revista à mão; run de 1 domínio
≤ 15 min; 5 achados do `.md` reproduzidos pelo comando do relatório; latência do alvo antes/depois
sem degradação (o teste não pode derrubar o cliente); custo por run registrado.

## 11. Riscos

Dano/legal (rate, janela, posse, kill switch) · template nuclei que quebra (versão pinada, fixtures,
atualização semanal testada) · falso negativo parecer sucesso (a cobertura é o antídoto) · custo de CPU.

## 12. Duas decisões minhas (digo e sigo, salvo ordem contrária)

1. **Pagamento**: AbacatePay (já testado por nós) em vez de gateway próprio — o gateway é produto,
   não infraestrutura.
2. **Motor em Python** (não Node): todas as ferramentas e o secrag já falam Python; a web fica em Next.
