# Plano — Profanus: de "scan de homepage" a "varredura completa de uma URL"

Pesquisa e plano, 28/11/2026. Complementa `RESEARCH-ANTI-FP.md` (que trata de *não mentir*);
este trata de **fazer de facto**. Regra que atravessa tudo: **um achado só existe quando há
testemunho reexecutável** — o pedido, a resposta, o controlo negativo e duas amostras.

---

## 0. Veredicto em dez linhas

1. O motor hoje descobre ~155 endpoints e testa **3** (`urls[:3]`, `urls[:2]`). Não é um problema
   de portões: é de **cobertura**. Nenhum portão salva uma máquina que só olha a homepage.
2. Quem entrega a sério (XBOW, Shannon, Strix, PentAGI, Haxset) converge em três coisas:
   **um ambiente real** (browser + terminal + ferramentas), **um objectivo por agente**, e
   **validação por reexecução** do PoC — código reenvia, modelo só lê os bytes.
3. O que a indústria chama "sem falsos positivos" é, medido: XBOW resolveu 85/104 benchmark em 28 min
   (um sénior: 85% em 40 h); a Doyensec validou à mão **cada achado** de dois produtos comerciais e
   mediu 96% de TP (XBOW) e 89% (Aikido) na app Fider — não é zero FP. A meta honesta é **≥90% de
   precisão com testemunho**, não 100%.
4. O maior salto de qualidade por euro gasto **não** é um agente: é **ligar o E1 ao E3** e dar a cada
   classe um testemunho + controlo negativo. O agente vem depois, como explorador, nunca como juiz.
5. Temos no tisme **14.065 templates nuclei** (v3.11.1), 16 cores, 31 GB, Docker — e **falta**
   a camada de campo: gf, gau/waybackurls, kxss, qsreplace, arjun (temos), commix, ghauri, sstimap,
   kiterunner, graphw00f, um browser. A lista medida está no §3.3.
6. "Varredura completa" de uma URL tem de significar **uma matriz de classes com estado**
   (testada / falhou / não aplicável), não "o nuclei correu".
7. O que hoje não testamos é exactamente o que paga: XSS armazenado, SQLi, SSTI, SSRF, LFI, IDOR/BOLA,
   JWT, CSRF, upload, lógica de negócio. Cabeçalhos são o que sobra quando não se ataca nada.
8. Sem contas de teste o produto nunca verá IDOR/BOLA — a classe mais valiosa de um PTaaS. Tem de ser
   pedida ao cliente no intake (2 contas, 2 papéis), tal como Shannon e Strix fazem.
9. O relatório tem de distinguir **Falhou** de **Não aplicável** de **Não testado**. Hoje diria "ok"
   para metade da aplicação sem lhe ter tocado (APTS-RP: um Pass só existe se um teste correu).
10. Uma pessoa, quatro semanas: F0 funil+testemunho, F1 injecção, F2 acesso, F3 browser+lógica.
    Cada fase é demonstrável num alvo real no fim.

---

## 1. O que os sistemas que entregam a sério fazem (pesquisa)

### 1.1 XBOW — o validador é o produto

Arquitectura em quatro fases: descoberta → exploração (agentes de vida curta, **um objectivo por
agente**, contexto fresco, aposentados depois de cada missão "para evitar enviesamento") → validação
(reproduzir o exploit em ambiente controlado) → relatório com instruções de reprodução. Números
publicados pela própria: 85% dos 104 benchmarks em 28 minutos, contra 85% de um sénior em 40 horas;
topo do HackerOne em 2025. No HN, a equipa descreve **validators** — "revisores automáticos que
confirmam cada vulnerabilidade" — como o que os impediu de inundar clientes com ruído.

Lições que nos servem: (a) um agente sem objectivo claro vagueia; (b) sem validador, a velocidade é
uma fábrica de FP; (c) o relatório mostra o exploit, não a opinião.

### 1.2 Shannon — "No exploit, no report"

Pipeline de seis estágios: análise do código-fonte para *candidatos* → recon do alvo a correr →
reconciliação (merge+dedup) → agentes de exploração → **validação que descarta tudo o que não
demonstrou** → relatório PDF/Markdown + SARIF. Cinco classes no OSS: autenticação, autorização,
injecção, XSS, SSRF. O `status: exploited` é o que conta para o gate de severidade no CI. O próprio
README diz duas coisas que devemos copiar para o produto: **um scan incompleto tem de se distinguir de
um scan terminado sem achados**, e o resultado precisa de revisão humana.

### 1.3 Strix, PentAGI, Cairn — o ambiente é a ferramenta

Strix: contêiner Kali com **proxy de intercepção HTTP, browser automatizado, terminal, Python** e dezenas
de ferramentas; agentes em grafo que partilham descobertas; três modos (quick/minutos, standard/30-60
min, deep/1-4 h) com tecto de orçamento e limite de turnos por agente. PentAGI: stack Docker, 20+
ferramentas, Postgres+pgvector para memória, Neo4j para o grafo de alvos. Cairn: um quadro negro de
factos e intenções.

Lição: o que separa um agente útil de um chatbot é o **sandbox com ferramentas reais e um browser**.
Para nós, o equivalente já existe: tisme. O que falta é o **browser** e o **cérebro de plano**.

### 1.4 A validação, ao detalhe: Haxset (o melhor texto de engenharia que li hoje)

- Código extrai até três pedidos HTTP de cada PoC, **verifica o escopo**, e **reenvia-os**; um
  *evidence ledger* append-only guarda pedido+resposta com hash.
- O validador (um modelo) **lê o ledger**, não o resumo do agente. "Código envia o pedido; o modelo
  julga bytes que não escreveu."
- Prova válida: marcador não adivinhável ecoado; **comparação entre duas respostas só conta com
  controlo negativo** — desfaz a causa e mostra que o efeito desaparece. A página catch-all falha
  esse teste.
- A severidade está **travada ao tipo de prova**: prova de versão/banner → tecto Low; comparação fraca
  (ex. comprimento da resposta) → tecto Medium; High/Critical só com reprodução funcional.
- Cobertura: OWASP Top 10 **Pass só se um teste correu**; categoria não testada imprime **N/A**;
  código recusa qualquer mudança que limpe um Fail.

Isto é, palavra por palavra, o que o nosso `RESEARCH-ANTI-FP.md` pede — com uma diferença: eles têm
o ledger e o replay. É o nosso `Witness`.

### 1.5 RedAmon — o pipeline que já pensa como um produto

Pipeline em grupos com paralelismo por grupo, grafo de conhecimento como produto, filtros de escopo
(Public Suffix List, RoE, DNS de posse), sessão autenticada com regra "tudo ou nada" para onde o
cookie pode ir, *circuit breakers* por fornecedor, e — o capítulo que nos interessa — **"Why a finding
is believed"**: 33 verificações próprias + uma sempre ligada, o **controlo catch-all** (pede um
caminho que não pode existir ao lado do hit e compara), prova de bypass de WAF (assinatura bloqueada na
borda + origem 2xx + ≥80% de tokens iguais) e o filtro de nuclei (resposta com rate-limit ou página de
bloqueio → descartado).

### 1.6 reconFTW — o que "completo" quer dizer para o campo

Fases: OSINT → subdomínios → análise web → vulnerabilidades. Cada função tem checkpoint
(`.called_fn/`), há retry com backoff, circuit breaker por ferramenta, modo DEEP (wordlists 100k+,
4-24 h) e DIFF (só o que é novo). A fase de vulnerabilidades é literalmente `nuclei → xss → sqli →
ssrf → cors → lfi → ssti → ...` — **uma classe por módulo**, cada uma com o seu binário.

### 1.7 O padrão que se repete

| Componente | XBOW | Shannon | Strix | Haxset | RedAmon | reconFTW | Nós (hoje) |
|---|---|---|---|---|---|---|---|
| Inventário + superfície | sim | sim | sim | sim | sim | sim | **sim** |
| Browser real | sim | sim | sim | sim | não | não | **não** |
| Matriz de classes de injecção | sim | 5 classes | sim | sim | parcial | sim | **não** (3 URLs) |
| Contas/papéis (IDOR/BOLA) | sim | sim | sim | sim | sessão única | não | **não** |
| OAST (SSRF/XXE/blind) | sim | sim | sim | — | — | opcional | cliente instalado, **nunca ligado** |
| Validador por replay | sim | sim | sim | sim (código) | catch-all | não | **falso** (só existe o ficheiro) |
| Cobertura honesta no relatório | parcial | sim (incompleto≠limpo) | — | sim (N/A) | parcial | não | **não** |
| Custo por run | alto | alto | médio-alto | alto | baixo | baixo | baixo |
| Determinismo | baixo | baixo | baixo | médio | alto | alto | **alto** |

A coluna "Nós" é a razão deste plano: temos o inventário e nada do resto.

### 1.8 O que a literatura diz que não devemos esperar de um agente

- **CVE-Bench** (arXiv 2503.17332, mar/2025): o melhor framework avaliado resolveu até **13%** de CVEs
  web reais. Um agente não é uma varredura.
- Estudo em rede viva de ~8.000 hosts (arXiv 2512.09882): agentes tiveram **mais FP que profissionais**,
  e o melhor framework ficou em 2º com 9 vulnerabilidades válidas e 82% de submissões válidas.
- O benchmark da XBOW **saturou** (≈100% em meados de 2026; o próprio repo diz que já não discrimina).
  Medir-nos contra ele serve para "não estamos quebrados", não para marketing.
- **Doyensec (27/5/2026, estudo independente, patrocinado pela Aikido)** — dois produtos comerciais
  (Aikido e XBOW) sobre duas apps sorteadas de 442; **cada achado validado à mão** por um pentester.
  App Fider: **XBOW 96% TP (24/25, 1 FP)** e **Aikido 89% TP (17/19, 2 FP)**; Photoview: **Aikido
  32/32 TP, 0 FP**. Achados reais de ambos: RCE, SSTI, SSRF, path traversal, mass assignment, race
  condition, open redirect, lógica, info disclosure. Lições exactas:
  (a) **a fasquia realista é 89-96% de precisão**, com validação humana, e o que separa os produtos é
  *quais classes apanham* — não o ruído;
  (b) os FP foram de **coisas que não se reproduziram** (Host-header poisoning inventado, race condition
  sem impacto) — a mesma lição do replay;
  (c) **o XBOW não suporta multi-utilizador** (só um conjunto de credenciais), logo IDOR/BOLA ficam por
  testar — fazer contas/papéis é uma vantagem nossa, não um detalhe;
  (d) relatórios sem **IDs de achado** e com contagens inconsistentes são um defeito de produto
  (o estudo teve de inventar os IDs); nós já temos `dedup_key` — usar como ID estável;
  (e) **inflação de severidade**: 5 médios deviam ser baixos, 2 informativos. O tecto por tipo de prova
  (§4.5) corrige isto por construção.

---

## 2. O "pessoal da darkweb" (e os caçadores de topo) — a stack que dá dinheiro

Não é magia, é **mineração de parâmetros + histórico + reflexão + um payload por classe**. A cadeia
canónica que qualquer caçador corre:

```
subfinder -d alvo | httpx -td            # inventário + tecnologias
katana -u https://alvo -jc -kf all        # crawl + endpoints de JS
waybackurls alvo | gau alvo               # URLs históricas (o que existia e voltou)
| anew urls.txt | gf xss                  # padrões: params que interessam
| qsreplace '"><svg onload=alert(1)>'     # payload
| dalfox pipe                              # execução
kxss  (quais params reflectem)  →  arjun -u (params escondidos)  →  x8
interactsh-client  (OAST para SSRF/XXE/blind)
sqlmap/ghauri (SQLi) · sstimap (SSTI) · commix (cmd) · jwt_tool · graphw00f · kiterunner (API)
```

O que isto ensina ao nosso motor:

1. **Histórico** (`gau`, `waybackurls`, Common Crawl) encontra endpoints que o crawl nunca vê — é
   gratuito e é a maior fonte de params em alvos reais.
2. **Reflexão primeiro** (`kxss`): um pedido por parâmetro com um marcador benigno diz em que params
   vale a pena gastar payloads. É o filtro mais barato que existe.
3. **Parâmetros escondidos** (`arjun`, `x8`): muitos bugs vivem em params que a app aceita e não anuncia.
4. **JS é superfície** (`katana -jc`, source maps, `semgrep`/`trufflehog` em bundles): endpoints e
   segredos.
5. **Uma classe por ferramenta**, nunca "um scanner que faz tudo".

---

## 3. Diagnóstico do nosso motor (medido)

### 3.1 O funil

| Estágio | Produz | Consome |
|---|---|---|
| E0 | 7 hosts, tech, componentes | — |
| E1 | **155 endpoints**, 23 de robots/sitemap/openapi, 3 de ffuf | — |
| E3 | — | **3 URLs** (cabeçalhos/CORS/cookies) + **2 URLs** (nuclei) |
| E4 | confirma | ficheiro de evidência (não reenvia) |
| E5 | relatório | 6 achados, todos higiene |

### 3.2 O que falta, por peça

| Peça | Estado | Efeito |
|---|---|---|
| Browser (Playwright/Chromium) | ausente | SPA não é crawlada; DOM XSS impossível; login com JS impossível |
| OAST activo (`interactsh-client -o`) | instalado, nunca ligado | SSRF/XXE/blind/CMD nunca provados |
| Contas/papéis | ausente | IDOR/BOLA/BFLA/critérios de autorização nunca testados |
| Mineração de params (arjun) | instalado, não usado | ataca-se só o que o crawl trouxe na query |
| Histórico (gau/wayback) | ausente | perde-se a maior fonte de params |
| Reflexão (kxss) | ausente | gasta-se payload em params que escapam |
| Classes além de headers | ausentes | relatório = higiene |
| `Witness` | ausente (§4.2) | não há prova reexecutável nem bloco "Reproduzir" |
| Cobertura no relatório | ausente | "não testado" parece "limpo" |

### 3.3 Inventário real do tisme (medido hoje, com PATH correcto)

**Presente:** subfinder, httpx, naabu, dnsx, tlsx, katana, nuclei (**v3.11.1, 14.065 templates**,
incl. `dast/`, `headless/`, `javascript/`), ffuf, dalfox, hakrawler, interactsh-client, arjun (Python),
jwt_tool, semgrep, testssl.sh, sqlmap, syft. 16 cores, 31 GB, Docker 29.10, Go 1.24.

**Ausente e necessário:** `gf`, `gau`/`waybackurls`, `anew`, `kxss`, `qsreplace`, `commix`, `ghauri`,
`sstimap`, `kiterunner`, `graphw00f`, `whatweb`, `nmap` (naabu cobre portas, mas nmap dá serviço/versão),
`trufflehog`/`gitleaks`, `nomore403`, `corsy`, `alterx`, `puredns`, wordlists grandes (assetnote/seclists),
**Chromium/Playwright** e um **servidor interactsh** próprio (ou aceitar o público, com o custo de escopo).

---

## 4. A arquitectura proposta

### 4.1 Princípios

1. **Um plano de ataque explícito**: nada se "perde" entre descobrir e atacar.
2. **Uma classe = um teste com pré-condição, testemunho e controlo negativo.**
3. **Prova antes de severidade**: a severidade máxima depende do tipo de testemunho.
4. **Cobertura dita o relatório**: Falhou / Passou / N/A / Não testado, com contagem.
5. **O agente propõe, o código prova.** Um LLM pode sugerir um candidato; para virar achado, tem de
   sobreviver ao replay de um pedido seu.

### 4.2 O contrato (novos tipos em `contract.py`)

```python
AttackUnit(endpoint, param, location, cls, score, source)   # o que atacar, porquê, com que prioridade
Witness(kind, request, expect, control, samples=2, verifier) # como se prova
Verdict(pass_, reason, sample_runs[], response_sha, excerpt, latency_ms)
CoverageRow(cls, applicable, tested_units, passed, failed, na_reason)
```

- `request`: método, URL, headers, corpo **e o curl equivalente** (o relatório mostra-o tal e qual).
- `expect`: `contains|regex|status|header_absent|location_host|callback|timing_gt`.
- `control`: um pedido irmão que **tem de não** satisfazer `expect` (o catch-all ou o valor benigno).
- `verifier`: id de função no E4 (`header_absent`, `marker_echo`, `oast_hit`, `bool_delta`,
  `time_delta`, `browser_dialog`, `idor_object`, …).
- `samples=2`: estabilidade; um achado que aparece 1× em 2 não é achado.

### 4.3 O pipeline (E0→E5, revisto)

```
E0  inventário      subfinder·dnsx·tlsx·naabu·httpx -td·whatweb·cdncheck     → hosts, portas, tech
E1  superfície      katana -jc -kf all · hakrawler · robots/sitemap/openapi
                    · gau/waybackurls · JS (jsluice/semgrep) · arjun · alterx · ffuf
                                                                              → endpoints+params+auth
E1.5 plano          materializa AttackUnits: (endpoint × param × classe), com score
                    (nome do param via padrões gf, reflexão, tech, tipo de página) e orçamento por perfil
E2  CVE             componentes (SBOM/tech) × secrag; VEX/backports; sem versão→"dependency-only"
E3  ataque          executa o plano, classe a classe; cada unidade devolve Candidate+Witness
E4  confirmação     replay(witness) ∧ ¬replay(controlo) ∧ 2/2 estável → Finding
                    catch-all, WAF-block, rate-limit, challenge-page → drop
                    dedup por (classe, causa, forma do param) com instances[]
E5  relatório       achado com curl+resposta, "como se provou", CWE/CVSS, correcção;
                    matriz de cobertura; SARIF com fingerprints e baselineState
```

### 4.4 A matriz de classes (o coração)

Colunas: **pré-condição** (quando se aplica), **ferramenta/sonda**, **testemunho** (o que tem de ser
verdade), **controlo negativo**, **tecto de severidade sem prova funcional**.

#### A. Configuração e exposição (sem injecção — barato, alto volume, baixo valor)

| Classe | Pré-condição | Sonda | Testemunho | Controlo | Tecto |
|---|---|---|---|---|---|
| CSP/HSTS/XFO/XCTO/Referrer | resposta `text/html` | 1 GET | header ausente/ fraco 2× | outra URL do mesmo host | low-medium |
| TLS | porta 443 | testssl.sh | protocolo/cifra/cert | — | low-medium |
| CORS | qualquer | 2 origens + `null` + `ACAC` | `ACAO` reflecte origem arbitrária **e** `ACAC: true` | origem legítima do próprio site | medium |
| Cookies | `Set-Cookie` | parser por mensagem | falta Secure/HttpOnly/SameSite em cookie de sessão | cookie não-sessão | low |
| Ficheiros/segredos | qualquer | ffuf + lista curta; `.git/HEAD`, `.env`, source maps | conteúdo característico (não catch-all) | caminho aleatório | medium |
| Páginas default / listing / stack trace | qualquer | GET em `/`, `/server-status`, paths | assinatura | catch-all | low |
| Métodos (PUT/DELETE/TRACE) | `OPTIONS` | 1 pedido | 200/201 real | GET | medium (só em safe mode off) |

#### B. Injecção com marcador (o valor)

| Classe | Pré-condição | Sonda | Testemunho | Controlo | Tecto |
|---|---|---|---|---|---|
| Reflexão (pré-teste) | param | 1 pedido com `zqx<rand>` | marcador ecoado no corpo/header | param aleatório inexistente | — (guia) |
| XSS reflectido | reflexão não escapada | dalfox + contexto HTML/attr/JS | marcador **executável** no contexto; browser: `dialog` aberto | valor benigno | high |
| XSS armazenado | formulário/escrita | POST + GET da listagem | marcador aparece noutro pedido | texto benigno | high |
| DOM XSS | browser | Playwright, hash/param → sink | `dialog` ou `window.__profanus` | URL sem payload | high |
| SQLi erro | param/JSON | `'`, `"`, `)` e variantes | assinatura de erro do SGBD **estável** | valor benigno | medium |
| SQLi booleano | param | `AND 1=1` vs `AND 1=2` ×3 | diferença estável (>3σ) com o mesmo comprimento | par verdadeiro/verdadeiro | medium |
| SQLi tempo | param | `SLEEP(5)`/`pg_sleep` ×3 | delta ≥4 s replicado; melhor: extracção (`version()`) | `SLEEP(0)` | high (com extracção) |
| NoSQLi | JSON | `{"$ne":null}`, `{"$gt":""}` | bypass de login / erro Mongo | valor literal | high |
| SSTI | param | `{{7*7}}`, `${7*7}`, `<%= 7*7 %>` | `49` avaliado; ideal: `{{7*'7'}}`=7777777 | literal `{{7*7}}` noutro param | high |
| LFI/traversal | param de ficheiro | `../../etc/passwd`, `php://filter` | conteúdo de ficheiro conhecido **ou canary nosso** | path normal | high |
| Command injection | param | `;sleep 5`, `$(id)`, OAST | output `uid=` / timing / callback | `;true` | critical |
| SSRF | param de URL | interactsh + metadata + redirect | **callback com token único** (e IP de origem) | URL benigna | high |
| XXE | upload/XML | entidade externa + OAST | callback ou conteúdo de ficheiro | XML sem entidade | high |
| Open redirect | param de retorno | `//alvo.tld`, `/\`, `?next=` | `Location` para host nosso | valor benigno | medium |
| CRLF | param em header/redirect | `%0d%0aSet-Cookie:` | header novo presente | valor benigno | medium |
| Mass assignment | JSON de user | `role`, `isAdmin`, `verified` | efeito observável (role muda) | mesmo corpo sem campo | high |
| GraphQL | endpoint `/graphql` | graphw00f + introspection + alias batching | campo proibido devolvido / introspection ligada | query mínima | medium-high |
| Upload | multipart | extensão, content-type, magic bytes, `../` | ficheiro servido/executado | .txt benigno | high |

#### C. Acesso e sessão (o que paga as contas de teste)

| Classe | Pré-condição | Sonda | Testemunho | Controlo | Tecto |
|---|---|---|---|---|---|
| IDOR/BOLA | ≥2 contas | ids do crawl (ints, uuids) trocados entre contas | objecto de B legível por A (com dado de B) | próprio objecto | high |
| BFLA | conta normal | endpoints de admin do crawl | 200 + conteúdo admin | próprio endpoint | high |
| 401/403 bypass | endpoint protegido | `X-Original-URL`, `..;/`, case, `%2e`, trailing dot | 200 onde era 403 | mesmo path normal | high |
| JWT | token | alg=none, chave fraca, claims | token forjado aceite / `exp` ignorado | token original | high |
| OAuth/OIDC | fluxo | `redirect_uri`, `state`, `id_token` | código entregue a host nosso / state ausente | redirect legítimo | high |
| CSRF | operação de escrita | sem token, `Origin` externo, `SameSite` | escrita aceite com Origin alheio | Origin próprio | medium-high |
| Enumeração/rate-limit | login/OTP | 10-20 pedidos, mensagens/tempos | diferença estável / N tentativas sem bloqueio | utilizador inexistente | medium |
| Session fixation/rotação | login | cookie antes/depois | mesmo ID de sessão | — | medium |
| Reset poisoning | reset | `Host`/`X-Forwarded-Host` | link com host nosso (confirmado pelo cliente) | host legítimo | high |

#### D. Lógica de negócio (mais difícil, mais valiosa — fase F3)

| Classe | Testemunho |
|---|---|
| Parameter tampering (preço/qtd/desconto) | total aceite ≠ esperado, com recibo/estado |
| Race condition (single-packet) | 2 usos de 1 cupão/saldo em 30 pedidos paralelos |
| Salto de passos | passo 3 aceite sem 2 |
| Quotas/limites | N+1 aceite |

### 4.5 O funil de confirmação (E4 a sério)

Ordem, e o que cada passo pode cortar:

1. **Escopo**: host fora do escopo → drop (e registar).
2. **Catch-all**: comparar com caminho impossível (mesmo status/classe de corpo) → drop.
3. **WAF/bloqueio**: 403/406 com assinatura do WAF, challenge Cloudflare/Akamai → *não testado* (não "passou").
4. **Replay do testemunho** 2× → tens de passar 2/2; senão, "instável" (guardar, não reportar).
5. **Controlo negativo** 2× → tens de falhar 2/2. Se o controlo também "passa", é catch-all → drop.
6. **Estabilidade**: corpo normalizado (nonce/csrf/timestamp/id removidos) — o que muda não conta.
7. **Dedup por causa**: (classe, host, path, forma do param) → 1 achado, `instances[]`.
8. **Severidade travada**: versão→Low; header→por classe; comparação→Medium; funcional→High/Critical.

Regra de ouro, copiada do Haxset: **um candidato que o validador não conseguiu reproduzir é um falso
positivo** — mas fica arquivado como "não adjudicado", nunca apagado. Um FP não é um erro de registo,
é um erro de prova.

### 4.6 Cobertura honesta (o que o cliente vê)

Uma tabela por classe com quatro valores — **Falhou / Passou / N/A / Não testado** — e, por baixo,
o número de unidades atacadas e o tempo. Regra: **Passou só existe se um teste correu**, e o relatório
mostra quantos endpoints × params foram atacados por classe. Se o browser não correu, DOM XSS é
"Não testado", não "Passou". É isto que separa um PTaaS de um scanner de cabeçalhos.

### 4.7 Perfis de scan

| Perfil | Tempo alvo | O que corre | O que fica de fora |
|---|---|---|---|
| Quick | ≤10 min | E0 + headers/TLS/CORS/cookies + nuclei (tech/cve/exposure) + reflexão na homepage + open redirect | crawl profundo, fuzz, param mining, OAST |
| Standard (omissão) | 1-2 h | + katana -jc + histórico + arjun (top N) + injecção em params reflectidos + OAST + ficheiros comuns + IDOR se contas | fuzz grande, DOM, lógica |
| Deep | 4-8 h | + fuzz grande + browser (SPA, DOM XSS, login) + todos os params + blind + race + lógica | nada (resumível) |

Checkpoints por unidade (como o reconFTW) para o deep ser retomável; orçamento explícito de pedidos por
unidade (ex. 40) e por run.

### 4.8 Onde entra o agente (F5, opcional)

Não como juiz. Como **explorador**: recebe o grafo (endpoints, params, reflexões, tech), um browser e
um terminal, e devolve *candidatos* no formato `Witness`. Orçamento por run (ex. 20 min, 200k tokens),
e um único trabalho: "encadeia o que já sabes". O que ele propõe passa pelo mesmo E4 que o resto. Se
falhar, o scan não perde nada.

---

## 5. Fases, entregas e critério de saída

### F0 — Funil e testemunho (3 dias) · **o mais rentável** — **FEITO (28/11, 22:20Z)**

- `profanus/witness.py` — `Witness` + `verify()` (replay 2/2, controlo 0/2) + verificadores
  (`header_absent`, `header_weak`, `header_regex`, `max_age_lt`, `cookie_flag`, `cors_reflect`,
  `location_host`, `marker_echo`, `framing`, `status`, `body_contains`, `catchall`).
- `profanus/plan.py` (E1.5) — `AttackUnit` por (endpoint × param × classe), perfis
  quick/standard/deep, prioriza endpoints vivos (200) e descarta os que o E1 já viu 404/410;
  `CoverageRow` por classe.
- `e3_classes.py` — executa o plano: reflexão por parâmetro (marcador `<zqx…>` que distingue
  eco cru de HTML-encoded), open redirect com controlo benigno, e cabeçalhos/CORS/cookies com
  testemunho. **Dedup pela causa** (título), não pela URL: 5 hosts = 1 achado com instâncias.
- `e4_confirm.py` — portão `witness` antes do baseline; **um achado que declara prova por
  testemunho e não a traz é cortado**; em run real, `probe`/`http_full` passam a existir
  (antes o "reproduz 2/2" era só o ficheiro existir).
- `e5_report.py` — matriz por classe (*Testado / N/A / Não testado*), linha **Prova** por
  achado, e `Reproduzir` = o `curl` do testemunho (o mesmo que o E4 reexecutou).
- `cli.py` — `--profile quick|standard|deep`.

**Medido em aqueceai.pro (28/11, 22:07Z, perfil standard, 4 min):** 48 endpoints descobertos,
11 unidades, 6 candidatos, **6 testemunhos reexecutados 2/2**, 5 achados (os CSP de dois hosts
agora são **1 achado com 2 instâncias**), 0 cortes; **4 de 22 classes testadas — 18 declaradas
"N/A: fase F1/F2/F3"**; 2 parâmetros em endpoints mortos (404) marcados como tal. Suite: **112
pytest verdes** (eram 89). O funil já consome tudo o que as classes actuais sabem atacar; o que
falta é *classe*, não ligação.

### F1 — Injecção (1 semana) · **FEITO (28/11, 23:30Z)**

Construido, e o que ficou de fora dito por nome:

- **`probes.py`** — oito sondas nativas: `xss` (reflexao verbatim, **so no contexto em que
executa**: html / attr / script), `sqli_error` (assinatura de SGBD), `sqli_bool`
(`1=1` como a base, `1=2` diverge), `sqli_time` (`SLEEP(5)` vs `SLEEP(0)`), `ssti`
(`zqx{{7*7}}` -> `zqx49`), `lfi` (`/etc/passwd`, `php://filter`), `crlf` (header novo), `ssrf`
e `cmdi` (OAST). Nenhuma reporta sem pedido + agulha + pedido irmao + controlo.
- **`oast.py`** — sessao `interactsh-client` no tisme por run, **token por unidade**
(`pf<hex>.<sessao>`), leitura incremental do JSON Lines. A prova de um SSRF/CMDi cego e o
call-back, e o E4 reexecuta o pedido e exige que o **contador suba** (um hit antigo nao prova
nada). O `remote-address` do call-back fica na evidencia (o IP de origem).
- **`witness.py`** — `compare` (pedido irmao), `baseline_url`, `elapsed`, e os verificadores
`verbatim`, `error_signature`, `bool_diff`, `time_delta`, `oast_hit`, `len_lt`.
- **`plan.py`** — tecto por classe e perfil; com `units_max` o orcamento reparte-se pelas
classes (round-robin) em vez de gastar tudo numa.
- **`gau` no E1** — o crawl de hoje nao traz parametros; o historico traz. Medido: aqueceai.pro
passou de 2 para 4 parametros (`?src`, `?next`), e sem isto a superficie de injectcao era zero.
- **`tests/lab.py` + `tests/test_funnel_lab.py`** — um alvo de laboratorio em processo (uma
rota por falha + `/bom`, o alvo limpo) e o teste E3->E4 completo: as oito classes provadas e
**zero achados contra `/bom`**.

**Nao feito nesta fase** (e por que): `arjun` para adivinhar parametros onde nao ha historico
(entra no perfil deep); `dalfox`/`sqlmap`/`commix` como motor (as sondas nativas dao prova
melhor e controlo; as ferramentas ficam para o deep); `xxe`/`nosqli`/`upload` (precisam de
corpo/JSON/multipart — sem formulario observado).

**Criterio de saida (cumprido no lab):** as oito classes provadas num alvo nosso, e o alvo
limpo sem um unico achado. No alvo real o que se mediu:

| alvo | parametros | classes testadas | achados de injectcao | falsos positivos |
|---|---:|---:|---:|---:|
| lab (8 rotas + `/bom`) | 10 | 8 | 8 | 0 |
| aqueceai.pro (28/11, quick) | 4 (2 do crawl + 2 do gau) | 13 de 23 | 0 | 0 |
| boca.agendapix.dev.br (quick) | 0 (SPA) | 1 de 23 | 0 | 0 |

**Fechado num alvo real (29/11):** `profanus/params.py` — descoberta NATIVA de parâmetros
(o tisme não tem arjun nem pip): linha de base duas vezes, `?nome=zqx<hex>` por nome, e um
nome só conta se a resposta diferir **e o delta repetir** na segunda amostra; numa página
que deriva sozinha, tamanho deixa de ser prova. Ligado ao E1 só no perfil deep, com tecto e
prazo, e a cobertura diz o que ficou cortado.

Medido em `public-firing-range.appspot.com` (30 min, perfil deep): 52 candidatos no E3 e **7
achados com testemunho reexecutado**, incluindo **XSS refletido (high, 44 instâncias,
verdict 2/2 com controlo 0/2)** e um open redirect. O relato completo, com o curl de
reprodução, está em `docs/RUN-real-target-F1.md`. O OAST não subiu nesse run, portanto
`ssrf`/`cmdi` ficaram **não testados** (e a cobertura diz isso, em vez de os dar por limpos).

O que fica para o critério inteiro: o mesmo contra **um cliente com formulários reais** — é
intake, não código.

### F2 — Acesso (1 semana) · **FEITO (29/11, 04:50Z)**

Construído, e o que ficou de fora dito por nome:

- **`access.py` — o intake.** Um JSON (`--accounts`) com as contas (login POST, `capture`
  cookie/json/header, `id` próprio, marcador por regex), os papéis e a superfície
  (`surface.idor`, `.admin`, `.graphql`, `.reset`, `.login`, `.post`). O login corre no E3b,
  a sessão vive no `Witness` de cada achado, e **o marcador é a peça que prova**: é o texto
  (o email) que só aparece na página daquela conta. Sem marcador não há IDOR.
- **O transporte aprendeu a falar como uma conta** (`witness.http_full` aceita `headers`,
  `method`, `body`). Antes só levava `Origin`, e sem Cookie nem POST nenhuma classe de
  acesso era provável. Os `Set-Cookie` repetidos deixaram de se perder (sessão **e** csrf).
- **`access_probes.py` — dez classes**, cada uma com o seu testemunho e o seu controlo:
  `idor` (a conta B lê A; controlo = B no próprio recurso), `bfla` (a função de admin corre
  para o papel de baixo; controlo = anónimo, senão é "falta de auth"), `bypass403` (12
  truques de caminho/cabeçalho; controlo = o mesmo pedido **sem** o cabeçalho do truque —
  lição medida: com ele, o controlo passava por construção), `jwt` (alg=none, HMAC fraco,
  assinatura não verificada; o "Bearer " fica, troca-se só o token), `csrf` (POST sem token
  e SameSite=None; controlo = sem cookie), `graphql` (introspeção), `massassign` (valor
  único que persiste no perfil; controlo = o perfil de **outra** conta), `reset` (Host
  poisoning), `ratelimit` e `enum`.
- **`stages/e3b_access.py`** — etapa própria (não dentro do E3): o E3 conta (endpoint, param,
  classe), o E3b conta **conta** e superfície. `plan.merge_rows` deixa o E3b reescrever só
  as linhas das suas classes. Sem `--accounts` a etapa não é um erro: diz classe a classe
  *por que não testou* ("precisa de 2 contas com marcador"), em vez de aparecer como passou.
- **`tests/lab2.py`** — a app de duas contas **com uma falha por classe**, e a mesma app
  **curada** (`hardened=True`): IDOR fechado, papel verificado, CSRF exigido, SameSite=Strict,
  429 no login, Host respeitado, introspeção desligada. É o `/bom` do F2.
- **`tests/test_access.py`** — 12 testes: cada classe morde, cada testemunho reexecuta (2/2
  com controlo 0/2), a app curada dá **zero** achados, e o funil E3b→E4 prova IDOR e BFLA
  com as instâncias listadas.

**Não feito nesta fase** (e por quê): `graphw00f`/`jwt_tool` como motor (as sondas nativas dão
prova melhor e controlo); OAuth/OIDC e SSO; 2FA/TOTP (precisa do browser, F3); race condition
de quota (F3).

**Critério de saída (cumprido no lab):**

| alvo | contas | classes testadas | achados | falsos positivos |
|---|---:|---:|---:|---:|
| lab2 (10 falhas + app curada) | 4 (2 papéis + API) | 10 de 10 | 10 | 0 |
| lab2 `hardened` | 4 | 9 (csrf N/A: SameSite=Strict) | 0 | 0 |

O que falta para o critério inteiro num cliente: **um intake real com duas contas**. O motor
sabe provar; o que não há é um alvo nosso com login. A peça que muda isso não é código: é um
cliente com duas contas e a superfície declarada.

**Provado numa app real (29/11, OWASP Juice Shop 20.5.0 em Docker no tisme):**

| achado | classe | prova |
|---|---|---|
| `GET /api/Users` com Bearer de `customer` devolve a lista inteira (inclui `admin@juice-sh.op`); sem sessão → 401 | BFLA (high) | testemunho 2/2, controlo 0/2 |
| `GET /rest/basket/{id}` devolve o carrinho de outra conta — 3 instâncias, incluindo o do admin | IDOR/BOLA (high) | testemunho 2/2, controlo 0/2 |

O que o alvo real obrigou a mudar: a `redact` da evidência só conhecia `password=…` em query
string e o Juice Shop manda `{"password":"…"}` em JSON — a password ficava na evidência.
Passou a redigir as duas formas. Também ficou dito no doc do run: `--remote offline` usa o
transporte de *fixtures* do sandbox, portanto o E3b precisa de `--remote tisme` para falar com
um alvo real. Intake em `docs/accounts.juiceshop.json`, relato em `docs/RUN-real-target-F2.md`.

**Cobertura honesta desse run:** 4 classes não testadas por falta de superfície declarada e 2
sem mordida — o relatório diz quais, em vez de as dar por limpas.

### F3 — Browser e lógica (1 semana) · **DOM XSS e retoma FEITOS (29/11); race/TOTP/SPA por fazer**

- **`profanus/browser.py`** — Chromium headless (`google-chrome`/`chromium`), local ou no
  tisme por ssh (`PROFANUS_CHROME` escolhe). Cada chamada leva o seu `--user-data-dir` e
  mata o que criou: o processo (grupo, não só o pai), o `timeout -s KILL` do lado remoto, e
  a pasta. Um Chromium órfão come um núcleo para sempre — já medido neste portátil.
- **`profanus/stages/e3c_browser.py`** — DOM XSS em três passos: (1) análise estática da
  página — tem uma FONTE (`location.hash`/`search`) e um SINK (`innerHTML`, `document.write`,
  `eval`)? (2) injecção no `#` (se a página descodifica) ou no parâmetro que o
  `URLSearchParams(...).get('x')` lê; (3) **prova por call-back OAST** — o único sinal que
  separa "o servidor devolveu o payload" de "o browser executou o payload". O controlo é o
  mesmo payload num parâmetro que a página não lê.
- **O testemunho é `kind="browser"`**: o E4 reexecuta-o num browser, não com `urllib` (que
  não corre JavaScript). `witness.verify` ganhou um `driver` opcional e o E4 passa-lhe
  `ctx.state["browser"]`.
- **O payload medido**: `<svg/onload=fetch('URL')>` — sem espaços e sem aspas duplas, para
  sobreviver ao fragmento, à query e a uma página que não descodifica. O `<img src=x
  onerror=...>` com `/` cola-se ao valor do atributo (`<img/src=x/onerror=...>` lê-se
  `src="x/onerror=..."`) — foi preciso medir para o saber.
- **`tests/lab3.py`** — a app onde o XSS só existe depois do JavaScript: `/dom` (hash →
  innerHTML), `/search` (`URLSearchParams` → innerHTML), `/safe` (a mesma fonte, com
  `textContent`) e `/hit` (o call-back). `tests/test_browser.py`: análise sem browser, o
  payload, a execução de JS, o achado provado (2/2 com controlo 0/2), a página sem sink e o
  funil E3c→E4.
- **Retoma (`--resume`)** — o `run()` guarda cada `StageResult` em `progress/<etapa>.pkl`
  com uma impressão digital (alvo, perfil, contas) e reaproveita o **prefixo** já feito. O
  teste conta as chamadas a `cli._load`: uma segunda corrida não pode gastar uma etapa paga.
  Limite dito por nome: os achados que vivem de um call-back OAST (ssrf, cmdi, DOM XSS) não
  sobrevivem a uma retoma do E4 — o domínio interactsh da corrida anterior já morreu.

**Saída CUMPRIDA (29/11):** 1 DOM XSS provado (lab3, verdict ok), 1 race de single-packet
provada (lab4: 8 pedidos → 1 incremento, janela de lockstep 0,866 ms contra RTT 1,1 ms;
controlo no recurso irmão com lock → 8/8), crawl de SPA e login com JavaScript/TOTP.

- **`profanus/race.py`** — single-packet: N sockets pre-abertos, o último pedaço do pedido
de cada um escrito em lockstep, respostas lidas depois. O testemunho é a **leitura do
estado** (o contador subiu menos de N), o controlo é o recurso irmão com lock (subiu
exactamente N). Verificador `race_lost` registado no import do pacote — o E4 precisa dele
mesmo quando a etapa vem da cache de uma retoma. Limite dito: a corrida em si fica na
evidiência, o replay relê o estado.
- **`profanus/spa.py`** — o crawl que o katana não faz: o DOM final dá as rotas que o JS
montou (`source=spa-dom`); os caminhos que o bundle chama saem da análise estática do `.js`
(`source=spa-bundle`). Só no perfil deep, com evidência e linha de cobertura próprias.
- **`profanus/login.py`** — TOTP RFC 6238 em stdlib pura e login que precisa do browser
(a página lê as credenciais do `#fragmento` e só então mostra o marcador). O testemunho leva
`{totp}` e o segredo, e **o código é gerado a cada execução** — cozido no URL, expirava entre
as duas amostras e o replay falhava (medido na suíte, não em teoria).

**Falta:** sinks que precisam de interacção (click/scroll), o XHR observado em tempo real
(exigiria CDP) e o orçamento de browser por perfil afinado com um alvo real.

### F4 — Métricas e provas (4 dias) · **FEITO no que mede (29/11)**

- **`profanus/bench.py`** — alvos com rótulo, não alvos inventados: `lab-injection`
  (`tests/lab.py`: 8 falhas plantadas + `/bom` limpo), `lab2-access` e `lab2-hardened`
  (`tests/lab2.py`: 10 falhas + a app curada). TP = achado numa rota onde há falha; FP =
  achado numa rota de controlo ou no alvo limpo; a higiene (cabeçalhos/cookies/CORS) fica
  fora do âmbito e é listada, não contada. Recall conta por **classe** plantada. Escreve
  `bench.json` (`by_class`, `totals`, `targets`).
- **Medido:** `tp=19 fp=0 fn=0`, **precision 1,0 / recall 1,0**, 17 de 17 classes
  plantadas achadas; o alvo curado dá zero. (`python3 -m profanus bench`, 2m40.)
- **`tests/corpus/rules.json`** — as 33 regras do `RESEARCH-ANTI-FP.md §7`, uma a uma:
  15 executáveis (`verifier`/`gate`, com o que um motor correto faz) e 18 `gap` com a razão
  escrita (r05 SameSite em cookie de terceiros, r20 backport/VEX, …). r09 fechou a sério
  (29/11: o `cors_reflect` passou a exigir ACAC `true`); r24 (dedup CVE+GHSA, sem mapa de
  alias) fica a única lacuna tolerada.
- **`tests/corpus/baseline.json`** — o contrato do CI: `corpus_fp_allowed: 1`,
  `bench_precision_min`/`bench_recall_min`: 1,0. `tests/test_corpus.py` e
  `tests/test_bench.py` falham se um merge subir FP, descer precision/recall, ou promover
  achado sem `witness`. Subir o baseline é mudar o ficheiro à mão, de propósito.
- **Métricas no relatório** — `report.md` ganhou a secção `## Métricas` e o `run.json` um
  campo `metrics` (`Run.metrics`): achados por severidade, testemunhos OK/total, classes
  cobertas, achados com evidência, e o que ficou **n/d** (n/d ≠ 0).

**Falta:** os benchmarks em docker do plano (OWASP Benchmark 2.740 casos, XBOW 104) — o
harness está feito e um terceiro alvo entra com `Target(...)`; o que não houve foi a corrida
em docker. E o corpus tem 18 regras por pinar em código (cada uma precisa da sua resposta
fixture; ficaram nomeadas para não parecerem feitas).

### F5 — Agente explorador (opcional, 3-5 dias) · **FEITO (29/11)**

- **`profanus/agent.py`** — o explorador. Recebe o que o funil já sabe (hosts, endpoints,
  contas, achados e o que ficou *não testado*), duas ferramentas (`http` e `browser`) e um
  orçamento (passos, chamadas, segundos); devolve **propostas** no formato `Witness`. Uma
  acção por turno, em JSON, validada antes de correr; resposta inválida tem uma segunda
  chance e depois para; a ferramenta que rebenta não mata o laço.
- **Três adaptadores**: `NodecodeRPC` (o real e **sem chave**, por `nodecode rpc` — um turno
  por pergunta; o texto vem em `turn.assistant_message_completed`, não na frame de
  conclusão), `OpenAIChat` (env `PROFANUS_LLM_URL/KEY/MODEL`) e `ScriptedLLM`/`CallableLLM`
  para os testes sem rede.
- **`profanus/stages/e3e_agent.py`** — a etapa opt-in: monta o contexto, liga as ferramentas
  ao transporte e ao browser do run, e converte cada proposta em `Candidate` com
  `proof="witness"`. **Quem decide é o E4.** Sem LLM diz "sem LLM configurado" e não inventa.
- **`tests/lab6.py`** — a falha que a matriz não vê: `/quote` dá um token, `/pay` aceita
  `qty` negativo e credita a conta. `tests/test_agent.py` (9 testes, o laço) e
  `tests/test_f5_lab.py` (4, ponta a ponta) — entre eles **o que importa**: uma proposta
  alucinada (um `expect` que não se verifica) é **derrubada pelo E4**.

**Medido (modelo real, `nodecode rpc`):** 29 s, 8 passos, 7 chamadas, 1 proposta — leu a
quota, descobriu que `/pay` é POST (levou um 405), pagou com `qty=-5`, viu
`{"charged":-50,"balance":50}`, propôs, e o E4 provou (2/2 com controlo 0/2). Numa
primeira tentativa (prompt sem exemplo) o modelo propôs a coisa certa mas com um `expect`
que não reexecutava: o E4 derrubou-a — o que é o desenho a funcionar.

**O 429 da chave gratuita** (medido a 29/11): a conta gratuita do nodecode dá 30 pedidos
por minuto e um orçamento `deep` (14 passos) passa-o. O adaptador espera 10 s e repete uma
vez; sem isso, um 429 no fim do run deitava fora tudo o que o modelo tinha descoberto. O
protocolo das frames tem teste com um `nodecode` falso (sem rede).

**Falta:** sinks com interacção, fluxos com mais de dois passos, e um orçamento de tokens
(o custo mede-se em passos e segundos, não em dinheiro).

**Calendário:** F0-F1 em duas semanas, F2-F3 na terceira/quarta, F4 a fechar. Uma pessoa.

---

## 6. Critérios de aceitação (o que "real" quer dizer, medido)

| Métrica | Hoje | Meta F0 | Meta F4 |
|---|---|---|---|
| Endpoints descobertos atacados | 3/155 (2%) | ≥60% | ≥90% (com orçamento) |
| Achados com testemunho reexecutável | 0% | 100% | 100% |
| Precisão (TP/[TP+FP]) em app real validada à mão | n/d | ≥85% | ≥90% |
| Classes testadas / classes aplicáveis (relatório) | 3 | 12 | 25+ |
| Vulnerabilidades de injecção provadas | 0 | ≥1 | ≥1 por classe no lab |
| Tempo do perfil standard | ~5 min | ≤2 h | ≤2 h |
| "Não testado" reportado como tal | não | sim | sim |

O teste de fogo é um alvo com bug conhecido: **Juice Shop** (XSS, SQLi, IDOR, JWT, lógica) e
**DVWA/bWAPP** (classes clássicas). Se não saírem lá, não saem num cliente.

---

## 7. Riscos e decisões abertas

1. **Contas de teste** (F2 depende): sem 2 contas, IDOR/BOLA — a classe mais valiosa — fica fora. Tem de
   entrar no intake do produto: "para autorização e IDOR, dê-nos 2 contas por papel".
2. **OAST externo**: o interactsh público põe o domínio do fornecedor no caminho; para clientes, um
   servidor próprio (`interactsh-server` + domínio). O escopo do callback tem de ser declarado no RoE.
3. **Tests mutativos** (race, PUT, upload, mass assignment): `safe` por omissão; o deep avisa e pede
   confirmação (ou corre em staging).
4. **WAF/rate-limit**: têm de produzir *Não testado*, nunca *Passou*. Já é a regra da cobertura.
5. **Browser vs 8 GB**: corre no tisme (16 cores/31 GB), em Docker com memória limitada; um browser por
   host, apagado no fim.
6. **Custo do deep**: orçamento de pedidos por unidade é o travão; sem ele, o deep come o alvo e o tempo.
7. **Segredos do JS**: `trufflehog`/`gitleaks`/`semgrep` — validar sempre o segredo (ex. chamar o endpoint)
   antes de reportar, senão é ruído.

## 8. O que **não** fazer

- Não pôr um LLM como portão (auto-correcção de LLM sem feedback externo é fraca — ICLR 2024).
- Não reportar versão/banner como High (tecto: Low sem prova funcional).
- Não contar "não testado" como limpo.
- Não testar mutações sem `safe mode`.
- Não crawl-ar sem orçamento ("deep" com 100k URLs sem tecto mata o scan e o alvo).
- Não perseguir o benchmark saturado da XBOW como prova de qualidade.

## 9. Fontes

- XBOW — "Core Components of an AI Pentesting Framework" (xbow.com/blog), "AI Penetration Testing Platform"
  (xbow.com/platform), benchmarks de validação (github.com/xbow-engineering/validation-benchmarks, saturação),
  HN 44367548 (validators).
- Shannon/Keygraph — README (pipeline de 6 estágios, "No exploit, no report", SARIF, cobertura).
- Strix — README/site (sandbox Kali, browser+proxy, modos quick/standard/deep, limites por turno).
- PentAGI / Cairn — comparativo Stingrai (13/11/2026), arquitectura, isolamento, limites.
- Haxset — "AI Pentest False Positives: Inside Haxset's Validator" (29/9/2026): ledger, replay, controlo
  negativo, tectos de severidade, N/A na cobertura.
- OWASP APTS 0.1.0 — 173 requisitos, 8 domínios (SE, SC, HO, AL, AR, MR, TP, RP); RP-001 (evidência bruta).
- OWASP WSTG v4.2 — 11 categorias (INFO, CONF, IDNT, ATHN, ATHZ, SESS, INPV, ERRH, CRYP, BUSL, CLNT).
- RedAmon — "Inside the Recon Pipeline": catch-all, prova de bypass de WAF, filtro de nuclei, circuit breakers.
- reconFTW — "Concepts & Architecture": fases, checkpoints, circuit breaker, DEEP/DIFF.
- Doyensec — "Comparing AI Application Security Testing Platforms: Aikido vs XBOW" (27/5/2026).
- arXiv 2503.17332 (CVE-Bench, ~13%), arXiv 2512.09882 (FP de agentes em rede viva), arXiv 2310.01798
  (LLMs não se auto-corrigem sem feedback externo).
- Inventário do tisme: medido nesta sessão (14.065 templates, ferramentas listadas no §3.3).
