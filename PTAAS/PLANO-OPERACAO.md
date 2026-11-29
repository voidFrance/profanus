# Profanus — modelo operado: eu testo, o cliente recebe (28/11/2026)

## A inversão

O cliente **não** dispara o scan. Ele **pede**, tu executas com o teu agente, e o resultado aparece
num portal assinado que ele abre por link. Três consequências, todas boas:

1. **O motor é teu.** Ninguém gasta a tua CPU, ninguém usa a tua rede como botnet ("scanner laundering"),
   ninguém faz 200 runs para testar. O custo por run fica sob o teu controlo.
2. **A qualidade é tua.** Cada relatório sai da tua mão (com o agente a preparar 95%): é isso que
   justifica preço de PTaaS em vez de preço de scanner.
3. **A UI do cliente encolhe.** Portal de leitura + feedback; nada de filas, quotas ou "iniciar teste".

## O fluxo real, em 8 passos

| # | quem | o quê | onde |
|---|---|---|---|
| 1 | cliente | recebe o link de intake, cadastra o ativo, paga o plano | `/i/<token>` |
| 2 | cliente | publica o registo DNS TXT (ou `.well-known`) e clica "verificar" | `/i/<token>` |
| 3 | tu | `profanus scan --org <slug> --asset <dominio>` — o agente corre E0–E5 | CLI/MCP |
| 4 | agente | `profanus deliver --run <id>` — assina e entrega no portal + e-mail com link | CLI/MCP |
| 5 | cliente | abre `/p/<token>`, lê os achados, descarrega o `.md`, marca "corrigido" | portal |
| 6 | cliente | pede re-teste (botão) — entra na tua fila com o plano dele | portal |
| 7 | tu | `profanus scan` outra vez; o portal mostra **diff** (fechou / abriu / ficou) | CLI/MCP |
| 8 | tu | `profanus follow-up --run <id>` — o agente escreve o e-mail com o que fechou | CLI/MCP |

## As quatro coisas que mudam face a "enviar o teste"

1. **Link mágico, sem conta.** O cliente abre `/p/<token>` (HMAC de `org_id` + `exp`, 30 dias).
   Sem password para esquecer, sem login para abandonar. Se quiser voltar, o mesmo link serve.
2. **Relatório assinado.** Ao entregar, a app guarda `sha256(report.md)` + `run_id` + timestamp em
   `reports`. O `.md` leva no front-matter esse hash. O cliente pode verificar que ninguém o alterou —
   e tu podes provar o que entregaste, quando. É a diferença entre "um PDF" e "evidência".
3. **Diff entre runs.** O portal mostra o que **fechou**, o que **abriu** e o que **ficou**. Isto é o
   que faz o cliente renovar: vê o score a descer. Sem diff, cada run é um documento novo e esquecido.
4. **Fila de pedidos com SLA.** O botão "re-teste" não corre nada: cria um `request` com plano,
   prioridade e prazo. Tu vês a fila num ecrã; o cliente vê "em fila desde…". Ninguém fica à espera
   de um botão que não faz nada.

## O que tens de construir (e em que ordem)

### Semana 1 — o caminho que já existe, fechado ponta a ponta
- `POST /api/internal/run` (HMAC) — cria o run a pedido do **operador** (o `POST /api/runs` de hoje é
  autenticado por sessão; este é máquina-a-máquina).
- `deliveries` + `/p/[token]` a ler runs, achados e `.md` (o `run-callback` já grava tudo).
- `reports` com `sha256` do `.md`; front-matter do relatório com `run_id` e hash.
- E-mail: um único template ("o teu relatório está pronto"), com o link e o `.md` anexado. SMTP
  simples (Resend/Postmark) — se falhar, o link fica no ecrã para copiar.

### Semana 2 — o que faz renovar
- Diff entre runs (`/p/[token]/diff?from=&to=`), com três listas: fechados, novos, persistentes.
- `findings.state` (open/fixed/wontfix/accepted) + botão "corrigi" por achado, com auditoria.
- `requests` (fila do operador) + ecrã `/ops` só teu: fila, runs recentes, tempo médio.
- `follow-up` no agente: gera o e-mail com o diff (texto curto, sem marketing).

### Semana 3 — o agente como operador
- **MCP `profanus`** com 4 ferramentas: `scan(asset, plan)`, `deliver(run_id, email)`, `diff(run_a,
  run_b)`, `followup(run_id)`. O teu agy já fala MCP (tens 21 servidores configurados) — passa a
  operar o sistema com uma frase, não com 12 comandos.
- Skill `maestri`: "scan + deliver + escreve o e-mail" numa instrução.

## Contrato do agente (o que ele faz e o que nunca faz)

- **Faz:** corre o motor no tisme, entrega, escreve o e-mail com o diff, propõe o próximo passo.
- **Nunca faz:** apaga runs, altera achados entregues (só o cliente marca `fixed`), muda preços, ou
  corre contra ativos sem `verified_at`.
- **Sempre:** deixa o `run_id` e o hash no e-mail; se o run falhar a meio, entrega o parcial com a
  tabela de cobertura (nunca um relatório vazio sem explicação).

## O que isto muda no frontend (menos trabalho, não mais)

- Sai: "iniciar run", quotas, estados de fila do lado do cliente, contadores ao vivo para o cliente.
- Fica: **portal** (`/p/<token>`) com 3 ecrãs — resumo (score + o que fechou), achados, diff — e
  **intake** (`/i/<token>`) com 3 passos (ativo, posse, plano).
- O teu `/ops` é interno, sem estética de marketing: tabela e números.

## Riscos, ditos

- **Dependes de ti.** Uma semana doente = fila a crescer. A mitigação é o agente fazer 95% e o SLA
  ser por plano (Growth = 5 dias úteis), não "24h".
- **Link mágico é uma credencial.** Token com HMAC, expiração, revogação por org, e o link não pode
  aparecer em logs (o `security-log` já sanitiza).
- **SMTP**: se o e-mail não sair, o cliente não sabe. O portal tem de funcionar com o link copiado à
  mão, e o envio tem de ser visível em `/ops` (sent / failed).
