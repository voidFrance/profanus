# R06 — DDoS, exaustão de recursos e estabilidade (28/11/2026)

Alvo: dev server `npx next dev -p 3100` em /home/teteu/profanus/PTAAS/app.
Ferramenta: `scripts/ddos.sh` → `scripts/loadgen.py` (urllib + threads, stdlib, 20 workers).

## O que estava aberto

| vetor | antes | depois |
|---|---|---|
| 200 × GET /dashboard, P20 | **200/200 = 200 OK** (sem limite) | 43×200 + **157×429** |
| 260 × GET /api/auth/session, P20 | 260 chegavam ao handler | **240×401 + 20×429** (teto exato) |
| 40 × POST /api/auth/login, P20 | 20×400 + 20×429 (limite de rota já existia) | igual |
| 20 × GET com 200 cabeçalhos extra | 200 | 200 (p95 0,55 s) |
| GET com URL de 8 000 caracteres | 200 | 200 |
| store em memória | **sem teto** (rodar o IP enchia a heap) | teto de 5 000 chaves + poda |
| IP do limite | primeiro salto do X-Forwarded-For (escrito pelo cliente) | último salto, ou `x-real-ip` do proxy |
| Host ausente/gigante | aceite | `400`; URL > 8 KiB → `414` |

Latência (dev, ruidosa): página 40×P20 p50 0,85 → 0,70 s, p95 1,16 → 0,91 s.

## Implementado

- `lib/edge-limit.ts` — limite de **primeira linha** no middleware, em memória, por IP e por classe:
  login 20/min, HMAC 120/min, escrita 60/min, API 240/min, página 120/min; teto 5 000 baldes com poda;
  `429` com `Retry-After` e `X-RateLimit-Limit/Remaining`.
- `middleware.ts` — Host obrigatório (≤ 253) → `400`; URL > 8 KiB → `414`; `/_next/*` isento (HMR);
  CSP por nonce intacta.
- `lib/ratelimit.ts` — teto de chaves (`MEMORY_MAX_KEYS = 5000`) + poda; XFF pelo último salto.
- `tests/ddos.test.ts` — 6 testes (`node --test`), **6/6 verdes**; `npx tsc --noEmit` limpo.

## O que ainda pode esgotar (para as próximas rondas)

1. **L4/L3**: nada disto segura flood de pacotes — falta proxy (Caddy/Cloudflare) com limite de conexões.
   O limite é por processo: com 2 instâncias, o dobro.
2. **Corpo**: o 413 é da ronda 05 (`lib/limits.ts`).
3. **SSE**: a rota ainda não existe; quando existir, precisa de timeout e teto de ligações por IP.
4. **Conta**: orçamento por conta em `assets`/`run-callback` ainda por ligar (segunda linha, Postgres).
5. `rate_limits` cresce com o número de IPs (poda só da própria chave).
