# R07 — bots, IAs sem censura e scraping (28/11/2026)

Objetivo do dono: nenhuma IA sem censura suga a API nem martela o sistema; e um humano nunca e
incomodado (nada de captcha obrigatorio). O que ficou, com prova.

## Pecas

| ficheiro | o que faz |
|---|---|
| lib/bots.ts (novo) | classify(ua, headers) -> human|bot|unknown + score + familia + razoes; budgetFor(); isApiClient(); honeypot (markHostile/isHostile, TTL 1 h, teto 2000 IPs); gate() — decisao pura e testavel |
| app/robots.ts (novo) | regras por UA: busca classica indexa a landing; 14 agentes de IA levam crawlDelay 10 e ficam fora de /api/ /runs/ /findings/ /assets /dashboard /.well-known/; * com delay 2 |
| app/sitemap.ts (novo) | so a superficie publica: /, /precos, /docs |
| middleware.ts | honeypot antes de tudo, bot sem cookie em API de conta = 401 antes da BD, orcamento por veredicto, X-RateLimit-Tier |
| tests/bots.test.ts (novo) | 15 testes, node --test, 15/15 verdes |

## Regras de classificacao (e porque)

- **Quem se identifica e bot** (GPTBot, Googlebot, curl/8, python-requests, HeadlessChrome): um UA
  declarado nao compra orcamento de humano so porque manda Accept-Language. Antes desta correcao o
  curl com cabecalhos de browser saia unknown (60/min) — media o disfarce, nao a identidade.
- **Sem identificacao e sem sinais -> unknown (60/min), nao bloqueio.** Bloquear por duvida castiga
  cliente real; 60/min ainda corta scraper.
- **Integrador != scraper:** UA de biblioteca a pedir application/json (o motor, um webhook do
  cliente) leva 120/min; a pedir text/html, 30/min.
- **/api/internal/*** ja e autenticada por HMAC: o orcamento de bot nao se aplica (a classe HMAC manda).

## Orcamentos (janela 60 s, somados ao limite da ronda 06 pelo minimo)

| veredicto | req/min |
|---|---|
| humano (sinais de browser + cookie) | 120 |
| desconhecido | 60 |
| bot declarado / headless / */* | 30 |
| integrador JSON | 120 |
| IP marcado pelo honeypot | **6** (1 h) |

## Provas (dev server :3100, 28/11 12:42)

```
browser (Chrome + sinais + cookie)   /dashboard  200  limit=120 tier=human
browser anonimo (sem cookie)         /dashboard  200  limit=120 tier=human
curl/8.5.0                            /dashboard  200  limit=30  tier=bot
python-requests  Accept: json         /api/auth/session 200 limit=120 tier=bot
python-requests  Accept: html         /dashboard  200  limit=30  tier=bot
HeadlessChrome/141                    /dashboard  200  limit=30  tier=bot
Googlebot/2.1                         /dashboard  200  limit=30  tier=bot
GPTBot/1.2                            /dashboard  200  limit=30  tier=bot
curl sem sessao                       /api/assets  401  X-Bot-Deny: bot-sem-sessao
browser sem sessao                    /api/assets  401  (requireOrg, sem deny de bot)
POST /api/internal/run-callback       /           401  (HMAC) limit=120 tier=bot
31 x curl num IP limpo                -> 30x200 + 1x429   (teto exato)
/__trap  +  9 x browser               -> 6x200 + 3x429   (IP hostil, 1 h)
/robots.txt                            bloco de 14 UAs de IA + crawlDelay 10
/sitemap.xml                           200
```

## Risco de bloquear cliente legitimo (dito em voz alta)

1. Um integrador que peca text/html num endpoint de API cai para 30/min — esta visivel no header
   X-RateLimit-Tier e a mensagem de 429 diz Retry-After.
2. Um browser muito antigo sem sec-fetch-* nem sec-ch-ua fica unknown (60/min) — nao e bloqueado.
3. O honeypot marca por IP: um NAT corporativo onde um bot toca em /__trap baixa o orcamento de toda a
   saida para 6/min durante 1 h. E 1 h e 6/min ainda serve um humano, mas e o ponto mais agressivo do
   conjunto e fica aqui escrito para poder ser revisto.

## O que passa as rondas seguintes

- O orcamento e **por processo**: com 2 instancias o teto dobra (o mesmo problema da R06) — quem
  resolve e o proxy (R08) ou o store em Postgres (R06).
- robots.txt e pedido de cavalheiro: o Bytespider ignora-o — dai o limite no middleware, nao o robots.
- Falta teste de integracao no CI que dispare os 6 UAs (hoje e prova manual com curl).
