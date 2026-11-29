---
report: 1
contrato: "1"
run: 20261128-200958
alvo: w09-mx10w78m.invalid
tipo: domain
inicio: 2026-11-28T23:09:58Z
fim: 2026-11-28T23:10:04Z
plano: "e0,e1,e2,e3,e4,e5"
achados: 4
ferramentas:
  dalfox: "fixture"
  ffuf: "fixture"
  httpx: "fixture"
  interactsh-client: "fixture"
  katana: "fixture"
  naabu: "fixture"
  nuclei: "fixture"
  osv-scanner: "fixture"
  sqlmap: "fixture"
  subfinder: "fixture"
  syft: "fixture"
  trufflehog: "fixture"
hashes:
  achados: "063750c0e9116c7a3757817e7c1ff07694fe8e8818cb427ddd748ecdf7e3babf"
---

# Relatório de verificação — w09-mx10w78m.invalid

## Cabeçalho do run

| campo | valor |
|---|---|
| Run | `20261128-200958` |
| Alvo | `domain` `w09-mx10w78m.invalid` |
| Início | 2026-11-28T23:09:58Z |
| Fim | 2026-11-28T23:10:04Z |
| Contrato | 1 |
| Formato | report 1 |

## Sumário

| severidade | achados |
|---|---:|
| critical | 0 |
| high | 2 |
| medium | 2 |
| low | 0 |
| info | 0 |
| **total** | **4** |

4 achados confirmados, 0 críticos e 2 altos.
Cada achado abaixo tem evidência guardada e um comando para reproduzir: se o cliente não reproduzir,
o achado está errado e nós queremos saber.

Começar por **F-01 — Apache HTTP Server path traversal e RCE** (high, 9.8): https://mail.exemplo.pt/. Correção: ver referência do CWE.


## Achados

### F-01 — Apache HTTP Server path traversal e RCE

- **Severidade:** high (CVSS 9.8)
- **Confiança:** version
- **CWE:** CWE-22
- **CVE:** CVE-2021-41773
- **Endpoint:** https://mail.exemplo.pt/
- **Versão corrigida:** 2.4.51

**Descrição:** Achado confirmado no estágio e2; o título e a evidência abaixo descrevem o comportamento observado.

**Impacto:** componente exposto no caminho de execução

**Correção:** Ver a referência do CWE — https://cwe.mitre.org/data/definitions/22.html

**Evidência:**

```http
(ver ficheiro de evidência)
```

| ficheiro | sha256 |
|---|---|
| `ev/e2-cve.json` | `b61e35146312f62d2c764ae201bdff23a02fc4f9f6f6c8b6b38fa5f012c49679` |

**Reproduzir:**

```bash
curl -sS -D- 'https://mail.exemplo.pt/' | head -40
```

**Referências:** https://nvd.nist.gov/vuln/detail/CVE-2021-41773

### F-02 — nginx resolver off-by-one (DNS response)

- **Severidade:** high (CVSS 7.7)
- **Confiança:** version
- **CWE:** CWE-193
- **CVE:** CVE-2021-23017
- **Endpoint:** https://exemplo.pt/
- **Versão corrigida:** 1.21.0

**Descrição:** Achado confirmado no estágio e2; o título e a evidência abaixo descrevem o comportamento observado.

**Impacto:** componente exposto no caminho de execução

**Correção:** Ver a referência do CWE — https://cwe.mitre.org/data/definitions/193.html

**Evidência:**

```http
(ver ficheiro de evidência)
```

| ficheiro | sha256 |
|---|---|
| `ev/e2-cve.json` | `b61e35146312f62d2c764ae201bdff23a02fc4f9f6f6c8b6b38fa5f012c49679` |

**Reproduzir:**

```bash
curl -sS -D- 'https://exemplo.pt/' | head -40
```

**Referências:** https://nvd.nist.gov/vuln/detail/CVE-2021-23017

### F-03 — PHP special character in URL parsing

- **Severidade:** medium (CVSS 5.3)
- **Confiança:** version
- **CWE:** CWE-20
- **CVE:** CVE-2021-21707
- **Endpoint:** https://api.exemplo.pt/
- **Versão corrigida:** 7.4.27

**Descrição:** Achado confirmado no estágio e2; o título e a evidência abaixo descrevem o comportamento observado.

**Impacto:** componente exposto no caminho de execução

**Correção:** Ver a referência do CWE — https://cwe.mitre.org/data/definitions/20.html

**Evidência:**

```http
(ver ficheiro de evidência)
```

| ficheiro | sha256 |
|---|---|
| `ev/e2-cve.json` | `b61e35146312f62d2c764ae201bdff23a02fc4f9f6f6c8b6b38fa5f012c49679` |

**Reproduzir:**

```bash
curl -sS -D- 'https://api.exemplo.pt/' | head -40
```

**Referências:** https://nvd.nist.gov/vuln/detail/CVE-2021-21707

### F-04 — XSS refletido no parâmetro q

- **Severidade:** medium (CVSS 0.0)
- **Confiança:** proved
- **CWE:** CWE-79
- **CVE:** -
- **Endpoint:** https://exemplo.pt/search?q=1

**Descrição:** Achado confirmado no estágio e3; o título e a evidência abaixo descrevem o comportamento observado.

**Impacto:** confirmado no alvo

**Correção:** Codificar a saída no contexto (HTML/atributo/JS) e aplicar CSP sem 'unsafe-inline'. — https://cwe.mitre.org/data/definitions/79.html

**Evidência:**

```http
(ver ficheiro de evidência)
```

| ficheiro | sha256 |
|---|---|
| `ev/e3-nuclei-api.exemplo.pt.jsonl` | `9f135b9232350994eaa91b6c980afc7a191d9a8e0436b0324fe0da8a78c016ea` |

**Reproduzir:**

```bash
curl -sS -D- 'https://exemplo.pt/search?q=1&q=<script>alert(1)</script>' | head -40
```


## Cobertura

| etapa | ferramenta | testado | saltado | nota |
|---|---|---|---|---|
| e0 | subfinder | 4 | 0 | passivo |
| e0 | tlsx | 0 | 0 | missing |
| e0 | dnsx | 0 | 0 | missing |
| e0 | httpx | 4 | 0 | jsonl |
| e1 | katana | 1 | 6 | crawl https://api.exemplo.pt |
| e1 | robots/sitemap/openapi | 5 | 0 | https://api.exemplo.pt |
| e1 | ffuf | 41 | 0 | 4 resultados em https://api.exemplo.pt |
| e1 | katana | 5 | 2 | crawl https://exemplo.pt |
| e1 | robots/sitemap/openapi | 8 | 0 | https://exemplo.pt |
| e1 | ffuf | 41 | 0 | 4 resultados em https://exemplo.pt |
| e1 | katana | 0 | 7 | crawl https://mail.exemplo.pt |
| e1 | robots/sitemap/openapi | 5 | 0 | https://mail.exemplo.pt |
| e1 | ffuf | 41 | 0 | 4 resultados em https://mail.exemplo.pt |
| e1 | filter | 0 | 4 | estáticos filtrados |
| e2 | cpe-match | 6 | 3 | 3 correspondências; 3 faixas |
| e2 | cve:http_server | 0 | 0 | base local cve-db.json |
| e2 | cve:nginx | 0 | 0 | base local cve-db.json |
| e2 | cve:php | 0 | 0 | base local cve-db.json |
| e3 | urllib | 3 | 0 | cabecalhos/cors/cookies; 5 endpoints com parametros |
| e3 | nuclei | 1 | 0 | https://api.exemplo.pt |
| e3 | nuclei | 1 | 0 | https://exemplo.pt |
| e4 | gates | 5 | 1 | 4 promovidos de 5 |
| e5 | - | 0 | 0 | etapa não correu |

## Metodologia

1. **Recon passivo** (subfinder, dnsx, httpx): inventário de hosts e do que cada um declara ser.
2. **Superfície** (katana, robots/sitemap, descoberta de spec, ffuf calibrado): endpoints e parâmetros reais.
3. **Vulnerabilidades conhecidas**: SBOM quando há, senão fingerprint -> CPE por faixa -> secrag (CVE/KEV/EPSS) -> prova com template.
4. **Classes de falha** (nuclei, dalfox, sqlmap, cabeçalhos/TLS/CORS/cookies): cada achado com payload.
5. **Confirmação**: sete portões - baseline, OAST, faixa CPE, alcançabilidade, reprodutibilidade 2/2, dedup, supressão.
6. **Relatório**: só o que passou nos sete; severidade limitada pelo contexto (CVSS 9.8 num componente não exposto não é crítico).

O que este relatório **não** promete: cobertura total das CVEs conhecidas. Só 6,2% das CVEs dos produtos mais comuns
têm template público; o que não tem prova sai como "por versão" e está marcado como tal.
