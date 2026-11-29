# Profanus — PTaaS

Pentest como serviço. O cliente cadastra o ativo, **prova a posse** (DNS TXT,
`/.well-known/profanus.txt`, meta tag), compra créditos por Pix, dispara um run e lê
achado por achado: severidade, CWE, CVE, endpoint, evidência (req/resp), versão fixa,
confiança — em `.md` pronto para IA, JSON e SARIF para CI.

Estado em **28/11/2026**: motor E0–E5 reexecutável, app com RLS por tenant, worker de
runs e deploy escritos. Sem clientes reais ainda.

## O que está aqui

| Caminho | O que é |
|---|---|
| `PTAAS/engine/` | Motor Python (≥ 3.11, sem dependências): E0 recon → E5 relatório. Offline-first, roda contra fixtures; fala com o tisme quando `PROFANUS_ENGINE_REMOTE=tisme`. `witness.py` reexecuta cada estágio e prova o resultado. |
| `PTAAS/app/` | Next.js 15 (App Router), React 19, TypeScript strict, Tailwind v4; Postgres 16 com **RLS por `org_id`**, Drizzle, auth própria (Argon2id, sessão rotativa). |
| `PTAAS/worker/` | Executor de runs em Node: fila por org, callback assinado por HMAC. |
| `PTAAS/deploy/` | systemd, Caddy, nftables, logrotate — o host como ele foi montado. |
| `PTAAS/security/` | Revisões R01–R09: superfície, ferramentas, auth, RLS, entrada, DDoS, bots, exposição, segredos. |
| `PTAAS/tasks/`, `PTAAS/docs/` | Planos por estágio, QA, pesquisa (anti-falso-positivo, ferramentas do mercado). |
| `PTAAS/ev/`, `PTAAS/evidence/`, `PTAAS/logs/` | Runs de fixture contra alvos `.invalid`. |

## Documentos

- `DESIGN.md`, `PLANO.md` — produto e plano geral.
- `PTAAS/STACK.md` — a stack decidida e a razão de cada peça.
- `PTAAS/PLANO-DESIGN.md`, `PLANO-ENGINE.md`, `PLANO-OPERACAO.md` — os três planos.
- `PTAAS/SECURITY.md`, `PTAAS/QA.md` — modelo de segurança e o que foi verificado.
- `PTAAS/docs/RESEARCH-ANTI-FP.md` — como o motor evita falso positivo.

## Correr

Motor (não precisa de instalar nada):

```sh
cd PTAAS/engine
python -m profanus doctor     # checa o ambiente
python -m profanus run --help
```

App:

```sh
cd PTAAS/app
cp .env.example .env          # preencher DATABASE_URL, PROFANUS_KEY, PROFANUS_HMAC
npm ci
npm run dev                   # http://localhost:3000
npm test && npm run typecheck
```

Worker:

```sh
cd PTAAS/worker
node index.mjs                # lê DATABASE_URL e PROFANUS_HMAC do ambiente ou de app/.env
```

## Segredos

Nada de valor real no índice: `PTAAS/app/.env` é local e está no `.gitignore`;
`.env.example` documenta cada variável e diz como gerar as chaves
(`openssl rand -hex 32` para `PROFANUS_KEY`, `openssl rand -base64 48` para `PROFANUS_HMAC`).
`node_modules/`, `.next*`, `tmp/`, `.codegraph/` e caches de Python também ficam de fora.
