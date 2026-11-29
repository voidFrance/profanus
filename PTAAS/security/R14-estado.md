# R14 — cenários de ataque com adversário de nível estatal (28/11/2026)

Base factual desta máquina (medida agora, não estimada): **6 cores, 7 GiB RAM**, Node v26.12.0,
Next 15.5.29, Postgres 16 em docker, **Caddy ausente**, **fail2ban ausente**, ufw ativo
(`deny incoming`, 22/80/443 + tailscale só nesses 3), app em `127.0.0.1:3100`.
Kernel: syncookies=1, somaxconn=4096, syn_backlog=4096, conntrack_max=262144,
`tcp_fin_timeout=15`. Argon2id: **24,5 ms por hash** → ~40 hashes/s por core, ~240/s na máquina.

Nível estatal significa: botnet alugada, tempo, dinheiro, e paciência para esperar um patch falhado.
Não significa mágica — 90% do dano vem de exaustão, não de exploit.

| # | cenário | cai primeiro | temos hoje | falta | custo |
|---|---|---|---|---|---|
| 1 | **L3/L4 volumétrico** (SYN flood, UDP amp via DNS/NTP, GRE) | o **uplink** — 1 Gbps mata um acesso doméstico antes de qualquer CPU | syncookies=1, backlog 4096, ufw drop | scrubbing ou CDN à frente; sem isso nada disto importa | **dinheiro** (Cloudflare/Path) |
| 2 | **L7 HTTP flood com UA de browser** | os 6 cores e o pool do Postgres, em segundos | edge limit 120/min/IP, 429 medido (157 de 200 cortados) | limite por **ASN/JA4** além de IP; botnet tem 50k IPs | grátis (JA4/Caddy) |
| 3 | **Slowloris / RUDY** (cabeçalhos e corpo em migalhas) | file descriptors e slots de conexão | nada no Node hoje (defaults: headersTimeout 60 s, requestTimeout 300 s) | `read_header 10s`/`read_body 15s` no Caddy + limites de conexão por IP | grátis (Caddyfile já escrito) |
| 4 | **Exaustão de TLS / HTTP-2 Rapid Reset** (CVE-2023-44487) | handshakes e streams | Node v26 (corrigido: fix em 18.18.2/20.8.1); Next fala h1.1 atrás do proxy | Caddy **≥ 2.7.5** (o nosso Caddyfile exige 2.8+) com limite de streams por conexão | grátis |
| 5 | **DNS**: hijack, NXDOMAIN flood, subdomain takeover | resolução e reputação | nada (DNS do registrador) | DNSSEC, CAA, registros de posse, monitor de takeover (nuclei `takeover` já corre) | grátis + domínio |
| 6 | **Credential stuffing + criação massiva de contas** | CPU (24,5 ms × N) e escrita | 20/min/IP no login, limite por identidade, 8 KiB de corpo | prova de trabalho (PoW) no registo; e-mail descartável bloqueado; teto global de contas/hora | grátis |
| 7 | **"Scanner laundering"** — cliente aponta 10 000 alvos para usarmos a **nossa** rede como botnet | reputação dos nossos IPs e do domínio | posse por DNS TXT, 5 req/s, 50 hosts/run, run ≤ 15 min | teto de runs/dia/org, 1 run concorrente/org, UA identificável, allowlist de egress e kill switch por ASN | grátis |
| 8 | **Supply chain** (npm malicioso, postinstall, typosquat) | a máquina, na instalação | `ignore-scripts=true`, `save-exact`, lockfile, `npm ci` | verificação de proveniência (npm provenance), revisão de diffs de lockfile em CI | grátis |
| 9 | **Insider com root / cryptojacking** | tudo, silenciosamente | systemd hardening escrito (`ProtectSystem=strict`, `NoNewPrivileges`, `MemoryMax=1G`) | auditd + alerta de CPU sustentada > 70% e de processos fora de unit | grátis |
| 10 | **Ransomware / deleção** | os dados; RLS não protege de `DELETE` | RLS por org (não é backup) | **não existe backup nenhum hoje** — `pg_dump` horário cifrado fora da máquina + WAL | grátis (disco) |

## Ordem de resistência (para não prometer o que não temos)

- **1 Gbps**: sobrevive-se ao L7 (limites no edge), **não** ao L3/L4 se o uplink for doméstico.
- **10 Gbps**: nada nesta máquina aguenta; só CDN/scrubbing com anycast.
- **Sem CDN**: aguenta botnet pequena (< 50 IPs) e flood de aplicação; cai com 50k IPs porque o
  limite é por IP e cada IP novo ganha orçamento. A correção grátis é agrupar por ASN e por JA4.

## Cinco mitigações grátis por ordem de impacto

1. **`pg_dump` cifrado de hora a hora + WAL** — o único cenário onde hoje perdemos tudo sem volta.
2. **Caddy à frente** com `read_header/read_body`, limite de conexões por IP e rate limit (o
   ficheiro está escrito; mata slowloris, amortece flood e esconde o Node).
3. **Agrupar o rate limit por ASN/JA4**, não só por IP — é o que distingue botnet de cliente.
4. **PoW no registo + teto global de contas/hora** — protege o Argon2 (o recurso mais caro que temos).
5. **Quotas do motor por org** (runs/dia, 1 concorrente, hosts/run) — impede usar-nos como botnet.

## O que só o dinheiro resolve

Scrubbing volumétrico, anycast e WAF gerida. Antes de pagar: medir. Se o uplink é 1 Gbps, o
primeiro Gbps de flood chega antes de qualquer regra nossa.
