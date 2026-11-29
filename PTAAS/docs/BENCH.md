# Benchmark — o que o motor acerta, e o que ele não vê

Medido em 29/11/2026, motor no commit `450f7ea`. Dois tipos de alvo: os **laboratórios
nossos** (rótulo escrito por nós, servidor em processo) e **um alvo real** (OWASP Juice
Shop, em Docker). A diferença importa: no laboratório o rótulo é o que plantámos; no alvo
real o rótulo é o que se verificou à mão, com `curl`, antes de o motor correr.

Reproduzir:

```bash
cd PTAAS/engine
python3 -m profanus bench                 # os laboratórios (portão de CI)
python3 -m profanus bench --real          # + o Juice Shop (mede, não é portão)
```

## Números

| alvo | tp | fp | fn | classes plantadas | classes achadas |
|---|---:|---:|---:|---:|---:|
| `lab-injection` (8 falhas + `/bom`) | 9 | 0 | 0 | 7 | 7 |
| `lab2-access` (10 falhas) | 10 | 0 | 0 | 10 | 10 |
| `lab2-hardened` (a app curada) | 0 | 0 | 0 | 0 | — |
| **laboratórios (total)** | **19** | **0** | **0** | **17** | **17** |
| `juice-shop` (alvo real, 2 contas) | 2 | 0 | 0 | 2 | 2 |

**precision 1,0 / recall 1,0** nos laboratórios (por achado / por classe plantada). No
Juice Shop, 2 de 2 classes no âmbito, 0 falsos positivos.

O `lab-injection` dá 9 TP para 7 classes porque o XSS morde em dois contextos diferentes
(param `q` da rota `/xss` e o reflexo verbatim de `/xss-escapado` é controlo que não morde):
o TP conta **achados**, a recall conta **classes**. É de propósito — um achado a mais na
mesma classe não aumenta a recall, mas também não é falso positivo.

## O alvo real: OWASP Juice Shop 20.5.0

Corre no tisme (`docker run -d --name profanus-juice -p 127.0.0.1:3005:3000
bkimminich/juice-shop`), alcançado por túnel ssh (a 3005 não está exposta ao exterior). O
intake é montado a partir da app, não escrito à mão: `bench.py::juice_intake` regista duas
contas, entra nelas e lê o `bid` (o id do carrinho) e o marcador (`"UserId":N`) de cada uma.

Rótulos, verificados com `curl` antes de o motor correr:

| classe | falha verificada | como se verificou |
|---|---|---|
| `idor` | `GET /rest/basket/{id}` devolve o carrinho de outra conta | alice (bid 6) lê o bid do bruno → 200 com o `UserId` dele; sem sessão → 401 |
| `bfla` | `GET /api/Users` devolve a lista inteira a qualquer conta registada | conta `customer` → 200 com `admin@juice-sh.op` na lista; sem sessão → 401 |

**Medido: 2 achados, 2 TP, 0 FP, 0 FN** (idor 1, bfla 1), ambos com testemunho reexecutado
2/2 e controlo 0/2.

Duas coisas que só se souberam medindo:

1. **O `bid` só existe depois do primeiro login.** Sem login, `/rest/basket/7` responde
   `{"status":"success","data":null}` — um IDOR que "não morde" e é falso negativo do
   teste, não do motor. O intake tem de entrar nas contas antes de declarar ids.
2. **A prontidão não é o `docker run`.** O container fica `Up` e responde `000` durante
   ~40 s; o `_up` espera por `GET /` = 200. Um alvo "em baixo" que só está a arrancar é a
   forma mais fácil de escrever um falso negativo.

## O que o motor NÃO viu (falsos negativos, com nome)

Nenhum dentro do âmbito medido. Fora do âmbito, e dito por nome:

- **Injecção no Juice Shop** (`sqli`, `xss`, `ssti`, …): não medida. O Juice Shop é uma SPA;
  o crawl de HTML do E1 não vê as rotas, e o crawl de browser é a frente SPA (F3), ainda em
  curso. — *o buraco é de cobertura, não de deteção, mas não está medido: n/d ≠ 0.*
- **As outras classes de acesso** (`jwt`, `csrf`, `massassign`, `reset`, `ratelimit`,
  `enum`): a superfície não foi declarada no intake, portanto o E3b diz "Não testado" em vez
  de as dar por limpas. O Juice Shop tem falhas destas classes; medi-las exige declarar a
  superfície (`surface.post`, `surface.login`, …), e isso ficou para quando houver um intake
  de cliente real.
- **Higiene** (CSP, HSTS, cookies, CORS): fora do âmbito por definição nos laboratórios (o
  servidor de teste não as controla) e contada como "higiene", não como acerto.

## O portão de CI

`tests/test_bench.py` falha se os números dos laboratórios descerem (`precision`/`recall`
abaixo de 1,0 em `tests/corpus/baseline.json`) ou se um achado sair sem `witness`.
`tests/test_corpus.py` é o outro lado: zero falsos positivos sobre as 33 regras do
`RESEARCH-ANTI-FP.md` (12 executáveis, 21 pinadas como lacuna conhecida).

O alvo real **entra como medição, não como portão**: ele depende de docker, de rede e de um
serviço que demora 40 s a subir — um portão que falha por infraestrutura ensina a ignorar o
portão. O que o CI guarda dos laboratórios é o que o motor controla.

## DVWA 1.10 (security=low) — segundo alvo real, 29/11

**Receita (reproduzivel no tisme):**

```bash
docker run -d --name profanus-dvwa -p 127.0.0.1:8081:80 vulnerables/web-dvwa
# setup COM o user_token (sem ele o POST redireciona e a base fica vazia):
curl -s -c j -b j http://127.0.0.1:8081/setup.php -o s.html
T=$(grep -o 'user_token" value="[a-f0-9]*' s.html | tail -1 | cut -d'"' -f3)
curl -s -c j -b j -d "create_db=Create+/+Reset+Database&user_token=$T" http://127.0.0.1:8081/setup.php
curl -s -c j -b j http://127.0.0.1:8081/login.php -o l.html
T=$(grep -o 'user_token" value="[a-f0-9]*' l.html | tail -1 | cut -d'"' -f3)
curl -s -c j -b j -d "username=admin&password=password&Login=Login&user_token=$T" http://127.0.0.1:8081/login.php
```

O motor corre no portatil, com tunel `ssh -N -L 127.0.0.1:8081:127.0.0.1:8081 tisme@tisme-mcp`, e a sessao
(`PHPSESSID=...; security=low`) entra no **transporte** (`http_full`), que e o caminho que as sondas usam.

**Medido (perfil standard, 6 endpoints declarados com query):**

| classe | achado | instância | verdict |
|---|---|---|---|
| lfi | LFI/traversal (`page`) | `/vulnerabilities/fi/?page=include.php` | 2/2 ok |
| xss | XSS refletido (`name`) | `/vulnerabilities/xss_r/` | 2/2 ok |
| sqli | SQLi por erro (`id`) | `/vulnerabilities/sqli/?id=1&Submit=Submit` | 2/2 ok |
| sqli | SQLi por erro (`username`) | `/vulnerabilities/brute/?username=admin&...` | 2/2 ok |
| headers | Server revela versão, CSP, anti-framing, Referrer-Policy, nosniff | home | 2/2 ok |

Total: **9 candidatos, 9 promovidos, 0 falsos positivos**. Nenhuma das falhas plantadas do DVWA foi
reportada sem existir, e as que o motor viu são reais (o `id=1'` devolve o erro do MariaDB; o `name`
reflete verbatim).

**Falsos negativos, por nome** (o que o motor NÃO viu neste alvo):

- **XSS armazenado** (`xss_s`) — precisa de um browser a executar; é a classe `domxss` (E3c), opt-in, e não
  correu neste run.
- **File upload**, **CSRF**, **insecure captcha** — precisam de multipart, de um POST com sessão (E3b) e de
  estado; a matriz de injecção não os cobre.
- **Brute force** como classe (`ratelimit`) — precisa de `surface.login` no intake (E3b), que aqui não houve.
- **SQLi cega** (`sqli_blind`) — o probe de erro não a apanha e o de tempo não estava no orçamento do
  perfil standard (2 de 82 unidades eram `sqli_time`).

**Dois bugs do motor que este alvo expôs** (ambos corrigidos):

1. O wrapper de ritmo do E3 (`TokenBucket`) **engolia os cabeçalhos**: `def http(url, timeout, origin)`.
   Sem sessão, o DVWA respondia com o login e **82 unidades davam 0 candidatos**. Passou a `**kw`.
2. `witness.fetch` só passava `headers`/`method`/`body` se a assinatura do transporte os nomeasse — um
   `**kw` não contava. Agora conta. Sem estes dois, "sessão aplicada a todas as sondas" (F2 no papel)
   era falso: só o E3b tinha sessão.

**O que fica a faltar para o DVWA valer como gate de CI:** o E1 não faz crawl autenticado (o katana vê o
login), portanto a superfície tem de ser declarada à mão. Isso é a próxima peça — o intake alimenta o E3b,
mas ainda não o E1.
