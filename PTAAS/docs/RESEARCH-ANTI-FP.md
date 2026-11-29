# Profanus — pesquisa: como melhorar o motor e afastar falsos positivos

Data: 28/11/2026 · Âmbito: motor (`PTAAS/engine`), relatório (`E5`) e o que a app tem de mostrar.
Método: (1) leitura do código que decide o que é achado; (2) medição do que os portões cortaram em runs reais;
(3) pesquisa externa (ProjectDiscovery, OWASP, PTaaS concorrentes, literatura 2026). Tudo o que é afirmação
sobre o nosso código tem ficheiro e linha; tudo o que é afirmação sobre fora tem fonte no fim.

---

## 0. Veredicto em dez linhas

1. Não temos falta de portões. Temos **portões que não medem nada**: sete portões, e nos runs reais
   eles cortaram **1 candidato em 5 — e foi o `dedup`**. A precisão de hoje vem da esperteza dos checks, não da confirmação.
2. `reachable` nunca reprova (todas as fontes põem `reachability="exposed"` ou `"proved"` à cabeça);
   `reproduces` em run real é **"o ficheiro de evidência existe"** — o relatório, entretanto, anuncia "reprodutibilidade 2/2".
   Isto é uma promessa escrita que o código não cumpre, e é o tipo de coisa que um cliente descobre.
3. O falso positivo que mata a marca **não é o "não existe"**, é o **"existe mas não interessa"** (higiene de cabeçalhos,
   cookie de analytics, `ACAO:*` que o browser ignora) e o **"por versão" apresentado como facto**.
4. O que falta de raiz não é mais uma heurística: é um **testemunho** (witness) por achado — uma afirmação
   verificável que o E4 re-executa contra uma resposta fresca. Sem objecto de prova, nenhum portão sabe
   se o achado é verdade; só sabe se o ficheiro existe.
5. O mesmo objecto resolve três problemas de uma vez: **prova** (portão), **comando de reprodução** (relatório)
   e **teste de regressão** (CI). É a peça com melhor razão custo/benefício de todo o plano.
6. Indústria já resolveu metade disto e vale copiar sem vergonha: eixo de **confiança separado da severidade**
   (Burp `Certain/Firm/Tentative`; ZAP chega a ter `False Positive` como valor), e **pré-condição vs prova**
   nos templates (nuclei marca matchers intermédios como `internal` para não virarem achados).
7. O lado CVE é o maior gerador de ruído de um scanner e o mais fácil de defender: **versão não é prova**
   (backports de distro), e a resposta da indústria é **VEX/CSAF** (`not_affected` + justificação) e ordenação
   por **EPSS/KEV/SSVC** em vez de CVSS puro.
8. Triagem por LLM funciona e está medida (FPR inicial >92% → 6,3% no melhor caso em OWASP Benchmark), mas
   **suprime vulnerabilidades verdadeiras** e depende do modelo/CWE. Regra: o LLM decide *quem olha*, nunca *o que é verdade*.
9. Sem número não há melhoria: **OWASP Benchmark v1.2 (2740 casos, 1415 positivos)** dá-nos precisão por CWE
   para as classes DAST; e um corpus nosso de **casos que NÃO devem disparar** (hoje há 1 teste destes em 85).
10. O caminho não é "cortar mais": é **aplicabilidade → prova → política**. Cortar antes de saber *porque* é o que
    transforma um scanner num gerador de falsos negativos — que é pior, porque é invisível.

---

## 1. Diagnóstico do nosso código (com evidência)

### 1.1 O que cada portão faz hoje vs. o que devia fazer

| # | Portão (`gates.py`) | O que faz hoje | O que devia fazer |
|---|---|---|---|
| 1 | `baseline_diff` | Só corre se `payload` não vazio; compara `sha256` do corpo cru; 2 amostras; anexa o payload como query string | Canonicalizar a resposta (nonce, csrf, timestamps, ids, whitespace) e comparar por **similaridade**, com **par de controle** (canário benigno) e 3 amostras; respeitar método/local do payload (path, body, header) |
| 2 | `oast_confirmed` | Correcto na ideia: token único por achado, callback obrigatório | Igual — mas hoje nenhum gerador emite `oast_token` (não há interactsh ligado ao E3) |
| 3 | `cpe_range_ok` | Honra `exact` e as quatro fronteiras | Falta o que dá 90% do ruído real: **backports de distro**, edição/porta do produto, e VEX |
| 4 | `reachable` | Lê `candidate.reachability`; **todas** as fontes escrevem `"exposed"` ou `"proved"` → passa sempre | Derivar do inventário (porta aberta, serviço em produção, path exposto) e nunca ter default |
| 5 | `reproduces` | Sem `probe`: passa se o ficheiro de evidência existe. Com `probe`: exige 2 respostas **iguais** | Re-executar **a afirmação**, não o URL nu: `verify(witness, resposta_fresca)`; e "igual" não prova que o header continua ausente |
| 6 | `dedup` | Dedup por chave exacta | Dedup por **causa raiz** (classe + valor + selector) → 1 achado com N instâncias, que é o que o cliente quer ler |
| 7 | `suppressed` | Lista de supressão por `dedup_key` até uma data | Deve ser **VEX**: `status: not_affected` + justificação padronizada + prazo + autor; e reabrir quando a versão muda |

### 1.2 O que os portões cortaram nos runs reais (medido)

Nos três `e4-gates.json` que existem em `ev/runs/` (o mesmo run replicado em três runs da app), o resultado é
sempre o mesmo:

```
suppress   5/5 passam      reachable  4/4 passam      cpe_range 3/3 passam
dedup      4 passam, 1 corta (o único corte)            baseline  1/1 passa
reproduces 4/4 passam
```

Cinco candidatos → quatro achados. **Um** corte, e é um duplicado.

Run real de hoje (28/11, 21:34Z, `aqueceai.pro`, `e0,e3,e4`, `--remote tisme`): **1 candidato → 1 achado, zero cortes**.
O `gate_log` desse único achado ("CSP ausente") diz, textualmente:
`reproduces: True — "evidência em ficheiro: e3-http-aqueceai.pro.json"` e
`reachable: True — "componente no caminho de execução exposto"` — para um **header em falta**, onde não existe
"componente" nenhum. O portão não mentiu por má-fé: foi-lhe pedida uma coisa e perguntou outra. Um portão com 100% de passes não é um portão:
é decoração com `gate_log` bonito. O plano (`PLANO-ENGINE §8`) pede exactamente a métrica contrária:
"**% de achados que morre em cada portão**". Temos o dado; ele diz que o motor não está a filtrar.

### 1.3 `reachability` é decorativa (grep de 3 linhas)

```
stages/e2_cve.py:82:      reachability="exposed"
stages/e3_classes.py:41:   reachability="exposed"   # cabeçalhos
stages/e3_classes.py:157:  reachability="proved"     # tudo o que vem do nuclei
```

Não existe uma única fonte de `"dependency-only"` nem de `""`. Ou seja: o portão 4 (o coração do §5 do plano)
nunca reprova, e o `CAP` de severidade (`contextual()`) nunca corta nada — `min(severidade, "high")` sobre
severidades ≤ high é a identidade. **A regra "CVSS 9.8 num componente não exposto não é crítico" não está implementada**;
está implementada a sua aparência.

### 1.4 `reproduces` em run real = "o ficheiro existe"

`sandbox.configure()` (modo offline) é o único sítio que faz `ctx.state["probe"] = probe`.
O caminho real (`--remote tisme`, `cli.py`) não põe `probe`. Logo `gates.reproduces(c, None)` devolve
`True, "evidência em ficheiro: …"`. E o `METHOD` do relatório (`e5_report.py`) diz ao cliente:

> "5. **Confirmação**: sete portões - baseline, OAST, faixa CPE, alcançabilidade, **reprodutibilidade 2/2**, dedup, supressão."

Isto é uma afirmação de auditoria que o código não sustenta. Corrigir é barato (um `http_probe` real por omissão) e
uma das coisas mais valiosas do plano: **o relatório nunca pode prometer o que o motor não fez.**

### 1.5 `baseline_diff` — quatro defeitos, um deles grave

- **Só corre com payload.** Achados sem payload (header, cookie, CVE) não passam por baseline nenhum — correcto em
  princípio, mas então precisam do portão equivalente: *aplicabilidade* (§3).
- **`_with_payload` anexa sempre como query string.** Para um XSS em POST, um payload de path (`/x/<script>`), ou um
  endpoint que já tem `?`, a "prova" testa outra coisa. Um template nuclei que casa no *body* de um POST passa o
  portão a testar um GET com `?matcher-name`.
- **Digest de corpo cru.** Qualquer página com nonce CSP, token CSRF, hora, preço, A/B test ou id de sessão muda entre
  duas chamadas → `"baseline instável"` → **descarta achados verdadeiros** (falso negativo silencioso). E o inverso
  também: um payload que só muda o nonce **passa** o portão sem reflexo nenhum (falso positivo). Este é o defeito
  mais caro dos quatro, porque corta nos dois sentidos.
- **Igualdade, não similaridade.** `difflib.SequenceMatcher` ou SimHash sobre o texto normalizado distingue
  "mudou 1% (token)" de "mudou o contexto onde o payload caiu".

### 1.6 CORS: reporta casos que o browser ignora

`_cors_check()` manda **um** `Origin: https://evil.example`, sem cookies, e:

- `ACAO: *` **com** `ACAC: true` → "origem curinga com credenciais", medium. Pela spec, `*` com credenciais é
  **inválido**: o browser rejeita a resposta. Não é um achado de CORS explorável; é uma inconsistência de configuração.
- `ACAO == evil` → "reflete qualquer origem", medium — sem (a) testar uma **segunda** origem para distinguir
  "reflete tudo" de "regex/allowlist que aceitou a nossa", (b) testar `Origin: null`, (c) exigir `ACAC: true`,
  (d) verificar que a resposta tem **dados** de valor. Reflectir `Origin` numa resposta pública e sem credenciais
  é o comportamento normal de uma API pública.
- Não verifica `Vary: Origin` (cache poisoning por CORS é outro achado, e a ausência de `Vary` muda a exploração).

### 1.7 Cabeçalhos e cookies: pré-condição ausente e um parser partido

`_headers_checks()` cria `Candidate(..., confidence="proved", reachability="exposed")` para tudo. Ou seja:
**uma observação de config é apresentada como prova.** Depois:

- **Pré-condição ausente.** "CSP ausente" num endpoint que devolve `application/json`, "anti-framing ausente" numa
  API, "HSTS ausente" num host que nem serve HTTPS directo, `SameSite` num cookie de analytics de terceiro —
  tudo isto é ruído legítimo para um relatório de pentest. Nada disto é verificado hoje.
- **`Set-Cookie` partido por vírgula**: `(low.get("set-cookie","") or "").split(",")`. `Expires=Wed, 21 Oct 2026 07:28:00 GMT`
  tem uma vírgula. Resultado: nomes de cookie inventados, e achados "Cookie sem Secure" que não existem. Além disso,
  `dict(r.headers)` colapsa múltiplos `Set-Cookie` num só.
- **Dedup por URL**: `dedup_key = sha256(url + title)` → o mesmo header em falta em 5 hosts dá **5 achados**, não 1 com
  5 instâncias. O §6 do plano diz "1 achado com N instâncias"; a app mostra números inflacionados, que o cliente lê como ruído.
- `HSTS com max-age curto` compara `< 15552000` (6 meses) — defensável, mas é política, não vulnerabilidade: pertence à
  secção de higiene, não à lista de achados.

### 1.8 nuclei: confiança total, sem reverificação

`_nuclei()` promove **tudo** o que o nuclei escreve a `confidence="proved", reachability="proved"`, com severidade do
template. Não há:

- exclusão de templates `intrusive`/`dos` (o plano diz "o cliente não autorizou mudança de estado"; `-etags intrusive` é uma linha);
- UA próprio (o UA `nuclei` é bloqueado por WAF em muitos alvos → respostas de bloqueio viram matches);
- registo do **hash do template** (sem isso, um template que muda muda os achados e não se sabe porquê);
- distinção entre o passo que **identifica** e o passo que **prova** (ver §2.2 — é exactamente o bug que a ProjectDiscovery
  corrigiu em 27 templates em Agosto de 2026);
- segunda fonte para severidade alta. Regra de ouro comercial: **critical/high só com prova reproduzível**; o resto é
  "potencial" (ver §3.3).

### 1.9 E2 / CVE: o gerador de ruído nº 1, e é o mais fácil de defender

- `e2_cve.py` casa por faixa de versão, mas o `_in_range()` **não honra `exact`** (o `gates._in_row` honra) → duas
  verdades sobre a mesma linha.
- **Backports**: RHEL/Debian/Alpine corrigem sem subir a versão. Um `nginx 1.24.0-2~deb12u3` pode estar corrigido e o
  CPE diz que não. Isto é *o* falso positivo clássico de SCA; a resposta da indústria é **VEX** (§2.5).
- `reachability="exposed"` à cabeça → o portão nunca corta.
- `severity` = CVSS do NVD. CVSS mede impacto potencial, não exposição; e é o mesmo número para milhares de clientes.
- `epss` e `kev` vão para o `evidence` mas **não entram na decisão nem na ordenação** — o dado está lá, o juízo não.

### 1.10 Relatório e SARIF: cada run "descobre tudo outra vez"

- `report.sarif` (`e5_report.py:339-346`) tem `ruleId`, `level`, `message`, `locations`, `properties.confidence`.
  **Não tem `partialFingerprints`, nem `baselineState`.** Para um PTaaS contínuo isto é o falso positivo mais irritante de todos:
  o mesmo achado de ontem aparece hoje como "novo". Um `partialFingerprints` estável (classe + header + endpoint normalizado)
  e `baselineState: new | unchanged | updated | absent` resolvem-no e dão de graça a métrica "novo / conhecido / corrigido".
- Não há separação entre **higiene** (headers, versões, cookies) e **vulnerabilidade** (injecção, authz, exposição).
  Um relatório de 30 linhas de higiene esconde 2 achados reais.
- `confidence` é texto livre (`proved | version | info`) e a app tem um `z.enum(['proved','version','info'])` em
  `app/api/internal/run-callback/route.ts:17` — acrescentar um nível obriga a mexer nos dois lados (é a dívida a pagar
  para o eixo de confiança do §3.3).

### 1.11 Degradação silenciosa: metade da cadeia de ferramentas estava desligada por um `head -1`

Este é o achado mais grave do dia, e não é de falso positivo: é de **falso negativo com cara de sucesso**.
`tisme.version(tool)` fazia `command -v X && X -version 2>&1 | head -1`, e o E0/E1 tratavam `version == ""`
como `missing` (`_have`: `str(tools.get(tool) or "") not in ("", "missing")`). Medido no tisme:

| Ferramenta | `-version \| head -1` | Efeito no motor |
|---|---|---|
| subfinder | `[INF] Current Version: v2.17.0` | ok |
| nuclei | `[INF] Nuclei Engine Version: v3.11.1` | ok |
| tlsx | linha com ANSI (não vazia) | ok |
| **httpx** | **linha vazia** (banner) | **E0 sem inventário**: sem hosts, sem tech, sem componentes → E2 vazio |
| **dnsx** | **linha vazia** | fallback de DNS perdido |
| **katana** | **linha vazia** | **E1 sem crawling** → superfície reduzida ao apex |
| **interactsh-client** | **linha vazia** | **OAST nunca ligado** → portão 2 nunca se aplica a nada |
| **ffuf** / dalfox | `-version` não existe (rc≠0) | E1 sem descoberta; E3 sem XSS dinâmico |

Consequência: o run de hoje testou **1 URL** e o relatório continuou a dizer, na metodologia, "superfície (katana,
robots/sitemap, descoberta de spec, ffuf calibrado)". Um scan que perdeu metade das ferramentas não se distingue de
um scan que não encontrou nada — e é exactamente o risco que o plano nomeia ("falso negativo parecer sucesso").

**Corrigido nesta sessão**: `tisme.version()` passa a devolver a primeira linha **não vazia** (preferindo a que
tem versão), e `command -v` decide a presença; `ffuf`/`dalfox` contam como presentes. Teste de regressão em
`engine/tests/test_tisme_presence.py`; suite do motor: **89 pytest, 0 falhas**.

### 1.12 O funil: 155 endpoints descobertos, 3 testados

Run já com a cura aplicada (28/11, 21:39Z, `aqueceai.pro`, `e0,e1,e3,e4`):

| Estágio | Descobriu | Testou |
|---|---|---|
| E0 | **7 hosts** (httpx) + 5 SANs | — |
| E1 | 142 endpoints (katana apex) + 13 (vulto) + 23 (robots/sitemap/openapi) + 3 (ffuf) | — |
| E3 | — | **3 URLs** em cabeçalhos/CORS/cookies, **2 URLs** em nuclei |

`e3_classes.run()` faz `urls[:3]` e `_nuclei(..., urls[:2])`. O E1 constrói ~155 endpoints com parâmetros e o E3
não os consome: `dalfox` e `sqlmap` continuam "só desenhados" (nota do MVP). Resultado: **recon decente, DAST de
página inicial** — 155 endpoints sem uma única injecção.

E o que saiu desse run: **6 candidatos → 6 achados, 0 cortes** — todos higiene (CSP ×2, HSTS, anti-framing,
Referrer-Policy, X-Content-Type-Options), **nenhuma vulnerabilidade**. Dois deles são **o mesmo problema contado
duas vezes** (CSP em dois hosts: dedup por URL), que é o §1.7 em estado puro.

Duas conclusões que ordenam todo o resto:
1. **Sem consumir a superfície, o motor só sabe falar de configuração** — e configuração é, por definição, o que o
   cliente menos quer ler. Melhorar o motor é, primeiro, ligar E1→E3 (injecção nos endpoints com parâmetros).
2. **Assim que o E3 crescer, o problema dos portões cresce 10×** — daí a ordem: testemunho **antes** de mais checks.

Fica a lição de desenho: **presença, versão e saúde são três coisas.** O `Coverage` devia ter
`present | absent | blocked | error | degraded`, e um run com ferramenta `absent` devia sair marcado **DEGRADED**
(não "concluído com 1 achado").

---

## 2. O que a indústria e a literatura já resolveram (e nós podemos copiar)

### 2.1 Confiança é um eixo, não um adjectivo

- **Burp**: cada issue tem `Certain / Firm / Tentative`. A prática de quem usa: "reproduzir tudo o que é medium ou acima,
  levar o request que o prova". (pental.io, 2026)
- **ZAP**: a confiança do alerta tem valores `High / Medium / Low / Informational / **False Positive**`. O falso positivo
  é **um estado do achado**, não um `delete` — fica registado, filtrável e auditável.
- O que isto nos diz: o nosso `confidence ∈ {proved, version, info}` é um eixo a fingir. Precisa de um valor
  **`observed`** (vimos, mas não provámos a exploração) e de um estado **`false_positive`** (com autor e motivo),
  separado de `suppressed` (decisão do cliente, com prazo).

### 2.2 Pré-condição ≠ prova (o bug que a ProjectDiscovery acabou de corrigir)

Em Agosto de 2026 a ProjectDiscovery abriu o PR #16719: **27 templates** marcavam como `internal` os matchers de
pré-condição (fingerprint do produto, passo de login), para que os passos intermédios **não produzam achados**.
Antes disso, "encontrei o WordPress" e "fiz login" saíam como se fossem a vulnerabilidade.

A wiki de matchers da mesma equipa dá a regra em três camadas: **identificação do produto** (o alvo é mesmo aquilo?),
**indicador da vulnerabilidade** (prova de exploração), **matcher de suporte** (status, content-type, tamanho, tempo) —
e diz explicitamente para nunca usar o de suporte como detecção primária.

Isto aplica-se-nos na hora: o nosso E3 não tem camada de identificação. "CSP ausente" num alvo que afinal é uma página
de erro do CDN é o equivalente exacto de "encontrei o WordPress".

### 2.3 Normalização e soft-404: onde nascem "centenas de falsos positivos"

A pentest-tools.com (PTaaS concorrente directo, modelo igual ao nosso: scanner + humano) documenta o seu **ML Classifier**:
páginas que devolvem 200 mas são erro (soft-404) "podem poluir os resultados com **centenas de falsos positivos**" nos testes
de descoberta. O que o classificador recebe é a receita do que devemos canonicalizar: URL, status, headers, **cadeia de
redirects** e o conteúdo **sem scripts, estilos, comentários, layout, elementos repetidos e atributos longos**.

Regra prática para nós: nenhuma descoberta (`ffuf`, `katana` + 200) entra sem **impressão digital da página de erro do alvo**
(3 caminhos aleatórios, normalizados, com similaridade) — e o `ffuf -ac` que já usamos é um começo, não a solução.

### 2.4 Triagem semântica por LLM: funciona, e é perigosa

Xiong & Zhang (Monash, arXiv 2601.22952, Junho 2026) mediram agentes LLM a filtrar SAST no OWASP Benchmark v1.2:

- os scanners, por omissão, marcam **>92%** dos casos não-vulneráveis (SonarQube: **94,6%** dos não-vulneráveis);
- o melhor agente desce isso para **6,3%**; em Java real (CodeQL, n=50) identifica **93,3%** dos FPs;
- **mas**: "aggressive FP reduction can come at the cost of suppressing true vulnerabilities", os resíduos concentram-se
  em CWE de política/criptografia (CWE-327, CWE-614), e o ganho depende do modelo (DeepSeek até piora com agente).

Tradução para o Profanus: um LLM a rever achados é um **bom segundo par de olhos e um mau juiz final**. Uso defensável:
`confidence=observed` + "reason for doubt" escrito pelo LLM, humano decide; **nunca** apagar achado por veredicto de modelo.
E há um bónus: o LLM vê o *request/response* guardado, o que é preciso para escrever o texto do relatório.

### 2.5 Lado CVE: VEX para a verdade, EPSS/KEV/SSVC para a ordem

- **VEX / CSAF** (`not_affected` com justificação: `component_not_present`, `vulnerable_code_not_present`,
  `vulnerable_code_not_in_execute_path`, `vulnerable_code_cannot_be_controlled_by_adversary`,
  `inline_mitigations_already_exist`) é o formato máquina-legível para dizer "esta CVE não me toca, e porquê".
  É exactamente o que a nossa lista de supressão devia ser, em vez de `{dedup_key, until, reason}`.
  Bónus comercial: um VEX exportável entra no DefectDojo/Jira do cliente.
- **Backports**: nenhum scanner de SCA escapa sem um adaptador por distro; é o FP nº1 e o mais caro de defender mal.
- **EPSS** (probabilidade de exploração em 30 dias) + **CISA KEV** (explorada de facto) + **SSVC** (árvore de decisão:
  exploração, automatizável, impacto técnico → `Act / Attend / Track* / Track`) servem para **ordenar**, não para decidir
  se é verdade. Substituir "severidade = min(CVSS, contexto)" por uma decisão SSVC é mais defensável, auditável e
  explicável ao cliente ("é KEV, é automatizável, está exposto → Act").

### 2.6 Medir em vez de discutir

- **OWASP Benchmark v1.2**: 2740 casos, 1415 positivos / 1325 não-vulneráveis, cada um mapeado a um CWE, com
  *scorecards* prontos para ferramentas DAST (o próprio projecto cita ZAP). Score = **TPR − FPR** (índice de Youden).
  As classes que ele cobre são exactamente as nossas DAST: XSS (455), SQLi (504), path traversal (268), command
  injection (251), LDAP (59), XPath (35), **CWE-614 cookie sem Secure (67)**, criptografia/aleatoriedade fraca (735).
  Correr o nosso E3/E4 contra ele dá-nos, pela primeira vez, **precisão por CWE** em vez de opinião.
- **Corpus de não-detecção** (o que falta e é o mais barato): para cada check, um fixture onde ele **não deve disparar**
  (endpoint JSON, página de erro 200, cookie de terceiro com `Expires` com vírgula, CORS público sem credenciais).
  Hoje há **1** teste deste tipo em 85 (`tests/test_e3.py:364`). Cada bug do §1 vira um destes.

### 2.7 Cross-run (o que faz um PTaaS ser contínuo)

SARIF tem `partialFingerprints` (identidade estável de um resultado) e `baselineState` (`new/unchanged/updated/absent`).
Sem eles, o segundo run é indistinguível do primeiro — e o cliente recebe 40 "novos" achados que já tinha.
É também a métrica que prova o SLA: "dos 12 de ontem, 9 continuam, 3 corrigidos, 1 novo".

---

## 3. Arquitectura proposta: três camadas em vez de sete portões

Os sete portões do plano não estão errados; estão **no sítio errado** (todos no fim, todos genéricos). A proposta
mantém-nos, mas cada um passa a receber um objecto que sabe do que está a falar.

```
E3 produz Candidate
   │
   ├─ A. Aplicabilidade  (o check aplica-se a este alvo?)         → senão: Observation, nunca Finding
   ├─ B. Testemunho       (a afirmação é verdadeira agora?)        → verify(witness, resposta fresca)
   └─ C. Política          (o que fazemos com o que é verdade?)    → confiança, severidade, agrupar, VEX, diff
```

### 3.1 A — Aplicabilidade (pré-condição declarativa)

Um ficheiro de dados, não `if`s espalhados (`checks/applies.yaml`):

```yaml
- id: headers.csp
  applies_when: { content_type: text/html, status: 2xx, method: GET }
  requires: [is_document]        # navegação, não recurso
- id: headers.hsts
  applies_when: { scheme: https, status: [2xx, 3xx] }
  exceptions: [behind_proxy_with_tls_at_edge]   # detectado por Via/X-Forwarded-*
- id: headers.frame
  applies_when: { content_type: text/html }
- id: cors.reflects_origin
  applies_when: { has_acao: true }
  requires: [acac_true, second_origin_confirmed, response_has_data]
- id: cve.version_range
  applies_when: { version_known: true }
  exceptions: [distro_backport_present]
```

Efeito medido esperado (a confirmar no primeiro run): a maior parte da "higiene" de um alvo moderno cai para
**Observações com nota de aplicabilidade**, e o relatório passa a ter 2 secções: *Vulnerabilidades* e *Higiene*
(com contagem, não com 20 linhas).

### 3.2 B — Testemunho (witness): a peça central

```python
@dataclass
class Witness:
    kind: str            # header_absent | header_equals | reflected_unencoded | status_delta
                         # | sql_boolean | time_delta | oast_callback | version_range | redirect_to
    request: dict        # método, url, params, body, headers, cookies  (o pedido que prova)
    expect: dict         # {"header": "content-security-policy"} / {"payload": "<pfs-7f3a>"} / {"delta_s": 5}
    counter: dict        # o pedido de CONTROLE que NÃO pode satisfazer expect (canário benigno)
    samples: int = 3
    verifier: str = "1"  # versão do verificador: achado diz com que código foi provado
```

`verify(w, http) -> (bool, dict)` devolve a decisão **e** a evidência atómica (headers relevantes, trecho, tempos).
O E4 passa a fazer, por achado, no máximo 1+1+samples pedidos, agrupados por endpoint (cache de baseline por URL),
com tecto de tempo por run.

Três usos, um objecto:

1. **Portão**: `verify()` é o portão 5 (reprodutibilidade) e o 1 (baseline) ao mesmo tempo, porque o *counter* é o baseline.
2. **Relatório**: o `request` gera o bloco `curl` do "Reproduzir" — o comando que o cliente corre é o mesmo que o motor correu.
3. **Regressão**: o `(witness, resposta de fixture)` vira um teste; e cada correcção de FP vira um `Witness` com `expect` invertido.

Exemplos por classe (é esta a tabela que o E3 deve implementar; hoje só existe o genérico):

| Classe | Pré-condição | Testemunho | Contra-teste (o que o refuta) |
|---|---|---|---|
| XSS refletido | resposta `text/html`, parâmetro refletido | payload em **contexto executável** (`<pfs>` presente, fora de atributo citado/entidade) | canário benigno `pfs7f3a` refletido **e escapado**; e o mesmo em `Origin`/`Accept` |
| SQLi booleana | parâmetro entra em query | resposta(T) ≠ resposta(F) **e** estável em 3 amostras; ou `time_delta ≥ 4s` repetido 3× | `T'` = variação do mesmo booleano que muda o resultado; mediana de 3 baselines |
| SSRF/RCE cega | parâmetro de URL/host | **callback OAST** com token único | sem callback em 60s = sem achado (nunca "possível SSRF") |
| Open redirect | parâmetro de URL | `Location` no host atacante, **após** seguir a cadeia | redirect relativo ou `Location` no próprio host |
| CORS | tem `ACAO` | 2ª origem diferente também refletida **e** `ACAC: true` **e** corpo com dados | `Vary: Origin` ausente, `Origin: null`, credenciais ausentes |
| Cabeçalho ausente | `text/html` 2xx document | header ausente **na resposta fresca**, mesma rota | estar presente na 2ª amostra (CDN inconsistente) |
| CVE por versão | CPE + faixa | versão na faixa **e** sem VEX `not_affected` **e** (KEV **ou** pré-auth **ou** serviço exposto) | backport de distro; `exact` da linha; componente só de build |

### 3.3 C — Política: o que fazer com o que é verdade

- **Confiança** (5 valores, alinhado com a indústria): `proved` (testemunho re-executado) · `observed` (visto, sem
  prova de impacto) · `version` (só faixa) · `heuristic` · `false_positive` (com autor/motivo).
  Isto obriga a mexer em `contract.py` **e** em `run-callback/route.ts:17`.
- **Severidade**: `severity = f(classe, confiança, exposição)`, com a regra **"critical/high exigem `proved`"** — senão
  descem a `medium` e vão com a nota "por confirmar". É a regra que mais protege a marca por linha de código.
- **Agrupamento**: `dedup_key = h(classe, selector, valor)` (sem URL) e `instances[]` com os URLs. O relatório conta
  achados, não ocorrências.
- **Supressão = VEX**: `{status, justification, impact_statement, author, until, reopens_if: {version_changed|header_present}}`.
- **Diff entre runs**: `partialFingerprints` + `baselineState` no SARIF; no `.md`, uma linha "estado vs. run anterior".

---

## 4. Mudanças concretas, por prioridade

### P0 — esta semana (barato, mede-se logo)

| # | Mudança | Ficheiro | Porque |
|---|---|---|---|
| 0 | **feito**: `version()` = presença + versão best-effort; `absent` ≠ "banner vazio" | `tisme.py` + `tests/test_tisme_presence.py` | httpx/dnsx/katana/interactsh estavam desligados; o run saía "OK" |
| 1 | `reproduces` com `http_probe()` por omissão em run real | `gates.py`, `e4_confirm.py` | hoje o relatório promete "2/2" e o código não faz nada |
| 2 | `reachability` derivada do E0/E1 (porta aberta + serviço) e sem default | `e2_cve.py`, `e3_classes.py` | o portão 4 nunca corta; o `CAP` nunca corta |
| 3 | cabeçalhos com `confidence="observed"` + **pré-condição** (content-type/status/documento) | `e3_classes.py` + `checks/applies.yaml` | tira do relatório o ruído "CSP numa API JSON" |
| 4 | `Set-Cookie` com parser a sério (`email.message` por mensagem, ou split com regex de `\w+=`) | `e3_classes.py` | `Expires=Wed, 21…` inventa cookies e achados |
| 5 | dedup por (classe, selector, valor) + `instances[]` | `e3_classes.py`, `e4_confirm.py` | 5 hosts deixam de ser 5 achados |
| 6 | CORS com 2ª origem, `Origin: null`, `ACAC` obrigatório, e `*`+credenciais despromovido a `low`/informativo | `e3_classes.py` | reportamos casos que o browser ignora |
| 7 | baseline: canonicalizar (nonce/csrf/timestamp/id), 3 amostras, `difflib` ratio | `gates.py` | descarta verdadeiros (instável) e aceita falsos (só o nonce mudou) |
| 8 | nuclei: `-etags intrusive,dos`, UA próprio, `template-id` + hash no evidence | `e3_classes.py` | templates intrusivos e UA bloqueado são FP e risco operacional |
| 9 | SARIF com `partialFingerprints` e `baselineState` (run anterior) | `e5_report.py` | mata o "achado novo" repetido |

### P1 — duas semanas (a peça que muda o jogo)

10. `Witness` no `contract.py` + `verify()` por classe + E4 a re-executar; `_repro()` passa a gerar de `witness.request`.
11. `checks/applies.yaml` + motor de pré-condições (dados, não código).
12. **Corpus de não-detecção**: para cada check, fixture que não deve disparar; e os 12 bugs do §1 como testes.
13. **Runner OWASP Benchmark** (docker, 2740 casos) → `precision` e `recall` por CWE no `run.json`.
14. VEX-shaped suppression + "higiene vs vulnerabilidade" no `report.md`.
15. `confidence` de 5 valores + migração do `z.enum` na app + badges na UI.
15-bis. **Ligar E1→E3** (injecção nos endpoints com parâmetros: dalfox para XSS, sqlmap para SQLi, e `testssl.sh`
    no TLS) — antes de afinar portões para uma máquina que só olha a homepage. É este item que transforma 155 endpoints
    descobertos em 155 testados, e é ele que faz os portões valerem alguma coisa.

### P2 — o mês (produto, não motor)

16. Triagem LLM **consultiva** (segunda opinião sobre o request/response guardado, com orçamento por run e veredicto registado).
17. SSVC/EPSS/KEV na ordenação; CVSS v4 quando o NVD migrar; adaptador de backports por distro.
18. Por cliente: supressão persistente, "FP reportado pelo cliente" como métrica, e o botão "reproduzido por humano" no
    fluxo de assinatura do relatório (o estado `proved` só passa a `signed` com nome humano).
19. Auth: `ctx.creds` existe e não é usado — sem sessão, metade dos FPs vem de "a app devolveu o login com 200".
20. Painel de qualidade do motor: gate-drop matrix, precisão por classe, tempo, "novos por run".

---

## 5. Métricas e critério de aceitação

| Métrica | Como se mede | Alvo |
|---|---|---|
| **Precisão dos promovidos** | amostra ≥20 achados × 3 alvos, revistos à mão | ≥ 95% (hoje: não medido) |
| **Portão decorativo** | nenhum portão com 100% de passes no `run.json` | 0 portões decorativos |
| **Precisão por CWE (DAST)** | OWASP Benchmark, score TPR−FPR | publicar o número, subir por release |
| **Falsos negativos por instabilidade** | `baseline instável` / total de candidatos | < 5% |
| **Repetição entre runs** | % de achados `baselineState=new` num re-scan sem mudança | < 10% |
| **Ruído de higiene** | linhas de higiene / linhas de vulnerabilidade no `.md` | ≤ 3:1 |
| **Custo** | pedidos por achado confirmado; segundos por run | ≤ 6 pedidos/achado; run ≤ 15 min |
| **Saúde do run** | ferramentas `present/absent/blocked/degraded` no `run.json` | 0 runs "concluídos" com ferramenta `absent` |
| **Superfície** | URLs/endpoints testados por host descoberto | ≥ 1 endpoint por host, e o declínio explicado |

Aceitação do plano inteiro: dos 6 achados de um alvo real, **nenhum** sem testemunho re-executado; e o relatório
`.md` contém, por achado, o comando que eu próprio corri para o provar.

---

## 6. O que **não** fazer

- **Não** desligar portões para "ter mais achados" (o funil não é o problema).
- **Não** deixar um LLM apagar achado (a literatura mostra supressão de verdadeiros).
- **Não** usar CVSS como severidade da tela, nem CVE por versão como "confirmado".
- **Não** comparar digests de corpo cru para decidir se algo mudou.
- **Não** reportar `ACAO:*`+credenciais como exploração de CORS, nem `SameSite` de cookies de terceiros.
- **Não** prometer cobertura de CVE (o próprio plano assume 6,2% de templates); prometer **"as provadas + as de versão com fix"**.

---

## 7. Anexo A — 30 regras de ruído que já vimos (base do corpus de não-detecção)

1. CSP ausente numa resposta `application/json` · 2. anti-framing numa API · 3. HSTS num host que só serve por HTTP
· 4. `X-Content-Type-Options` num 204 · 5. `SameSite` em `__cf_bm`/`_ga`/`datadome` · 6. `Secure` ausente num cookie
setado em `http://` · 7. `Server: nginx` sem versão (regex `[0-9]+\.[0-9]+` casa "nginx/1.2"? não: casa "1.2" em `nginx 1.2`)
· 8. `ACAO:*` sem credenciais · 9. `ACAO` ecoado com `ACAC` falso · 10. `ACAO` ecoado em 401/403
· 11. `Origin` ecoado mas sem `Vary` e resposta cacheada · 12. `Set-Cookie` com `Expires` (vírgula) → cookie inventado
· 13. soft-404 200 a responder a `ffuf` · 14. SPA fallback 200 para qualquer path · 15. CDN que injecta/limpa headers por POP
· 16. template nuclei a casar no corpo de um passo de login · 17. template `intrusive` a disparar WAF (403 refletido)
· 18. UA `nuclei` bloqueado → página de challenge com strings comuns · 19. CVE cujo produto está só na stack de build
· 20. CVE corrigida por backport de distro · 21. CVE com `exact` que o `e2._in_range` ignora · 22. CVE pré-auth num
serviço não exposto · 23. CVE de componente presente em 2 hosts → 2 achados · 24. duplicado CVE+GHSA do mesmo commit
· 25. reflexo inócuo de `<script>` em atributo citado · 26. reflexo só em `header` de resposta
· 27. XSS que só dispara com `Origin` atacante (não é XSS, é outro achado) · 28. "possível SSRF" sem callback
· 29. open redirect para o próprio host · 30. achado de ontem apresentado como novo (sem fingerprint)
· 31. ferramenta presente mas lida como `missing` (banner com 1ª linha vazia)
· 32. run "concluído" com metade das ferramentas ausentes
· 33. cobertura que diz "testado: 1 URL" sem que o relatório o grite.

---

## 8. Fontes

- ProjectDiscovery — *How to Write Unique Matchers in Nuclei Templates* (wiki, Set/2025):
  https://github.com/projectdiscovery/nuclei-templates/wiki/How-to-Write-Unique-Matchers-in-Nuclei-Templates
- ProjectDiscovery — PR #16719, *Fix false positives in flow templates by marking precondition matchers internal* (Ago/2026, 27 ficheiros).
- Pentest-Tools.com — *ML Classifier* (soft-404, o que o modelo recebe): https://pentest-tools.com/docs/ai/ml-classifier
- pental.io — *Burp Suite and ZAP scans to report findings with AI* (confiança do Burp, reproduzir medium+): https://pental.io/blog/burp-suite-and-zap-scans-to-report-findings-with-ai
- ZAP — *Alerts* (confiança: High/Medium/Low/Informational/False Positive): https://www.zaproxy.org/docs/desktop/start/features/alerts/
- Xiong & Zhang (Monash) — *Sifting the Noise: A Comparative Study of LLM Agents in Vulnerability False Positive Filtering*, arXiv:2601.22952v2 (Jun/2026).
- OWASP Benchmark Project (v1.2, 2740 casos): https://owasp.org/projects/benchmark
- OpenSSF — *VDR, VEX, OpenVEX and CSAF*: https://openssf.org/blog/2023/09/07/vdr-vex-openvex-and-csaf/
- CISA — *SSVC*: https://www.cisa.gov/resources-tools/resources/stakeholder-specific-vulnerability-categorization-ssvc
- CISA KEV + FIRST EPSS (ordenação, não verdade).
- SARIF 2.1.0 — `partialFingerprints`, `baselineState`.
