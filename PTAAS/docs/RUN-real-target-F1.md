# Run real — F1 (injecção num alvo real)

Estado: **FEITO (29/11, 11:12Z)**. Injecção provada num alvo real: 1 XSS refletido (high, 44
instâncias, verdict ok) e 1 open redirect (3 instâncias). O que se mediu e o que ficou de fora
está no fim.

## O que mudou no motor (feito e testado)

- `profanus/params.py` — descoberta **nativa** de parâmetros (o papel do arjun; o tisme não
tem arjun nem pip). Critério: linha de base duas vezes; `?nome=zqx<hex>` por nome; um nome
só conta se a resposta diferir **e o delta repetir** numa segunda amostra; numa página que
deriva sozinha (duas linhas de base com tamanhos diferentes) só contam o valor refletido ou
um status diferente — tamanho deixa de ser prova. Respeita o prazo do run e diz o que ficou
cortado.
- Ligado no E1 só no perfil **deep** (`_from_guess`), com tecto de 12 endpoints por host e
~65 pedidos por endpoint; evidência em `ev/e1-guess-<host>.json`, cobertura na ferramenta
`guess`.
- Testes: `tests/test_params.py` — 6 verdes (reflexão, página que ignora, status, página
que deriva, prazo, alvos só no deep). `tests/test_e1.py` — 28 verdes com a integração.

## O alvo escolhido (e por quê)

Medido em 29/11: `public-firing-range.appspot.com` responde 200 (1,9 kB) e reflete
verbatim. `demo.testfire.net` responde 200. `testphp.vulnweb.com`, `vulnweb.com` e
`zero.webappsecurity.com` estão fora (status 000).

O firing range é o alvo de teste do Google para scanners: páginas como
`/reflected/parameter/attribute_quoted?q=` devolvem o valor tal e qual:

```
$ curl -sS 'https://public-firing-range.appspot.com/reflected/parameter/attribute_quoted?q=zqx%22%3E%3Csvg%2Fonload%3Dalert(1)%3E'
... zqx"><svg/onload=alert(1)>"> ...
```

É injecção real (XSS refletido, contexto de atributo) num alvo que não é nosso.

## O run (em curso)

```
cd PTAAS/engine
python3 -m profanus run --asset domain=public-firing-range.appspot.com \
  --stages e0,e1,e3,e4,e5 --remote tisme --profile deep --rps 3 --run-minutes 10 \
  --out /tmp/f1-real
```

Medido até agora: E0 fechou (subfinder deu timeout aos 60 s; o httpx encontrou o host); E1
correu katana, gau e depois a descoberta de parâmetros (é a parte lenta: ~65 pedidos por
endpoint a 3 req/s).

## O que faltava (fechado em 29/11 — ver o fim)

1. **O orçamento do E1 comeu o do E3.** O `--run-minutes` conta do início do run, e o E1
deep com descoberta de parâmetros leva ~8 min: o E3 fica sem tempo e não prova nada. Correr
com `--run-minutes 30` (E1 ~8 min, E3 ~20 min a 3 req/s), ou tirar a descoberta de parâmetros
do caminho: `--profile standard` para E1 rápido.
2. Se o E3 chegar ao fim sem morder, a ordem do plano (por URL) põe `/escape/` e `/redirect/`
antes de `/reflected/` — nesse caso, correr o E3 sobre o `stage-e1.json` já gravado,
restringindo a superfície à família `/reflected/` (é selecção de âmbito, não trampa: o crawl
foi real e o ficheiro diz o que ficou de fora).
3. Escrever aqui: o comando final, o `id` do achado, o `verdict` do E4, e o `curl` de
reprodução que o próprio relatório gera (`report.md`, secção *Reproduzir*).

O processo deste run ficou a correr em background: log em `/tmp/f1-real.log`, estágios em
`/tmp/f1-real/stage-eN.json`.

## Resultado (29/11, 11:12Z)

O run fechou com 52 candidatos no E3 e **7 achados**, todos com testemunho reexecutado.

```
cd PTAAS/engine
python3 -m profanus run --asset domain=public-firing-range.appspot.com \
  --stages e0,e1,e3,e4,e5 --remote tisme --profile deep --rps 4 --run-minutes 30 \
  --out /tmp/f1-real
```

| id | achado | sev | instâncias | verdict |
|---|---|---|---:|---|
| F-01 | **XSS refletido (param `q`)** | high | 44 | 2/2, controlo 0/2 — payload verbatim |
| F-04 | Open redirect (`url`) | medium | 3 | 2/2, controlo 0/2 |
| F-02/03/05/06/07 | cabeçalhos ausentes (CSP, HSTS, anti-framing, Referrer-Policy, nosniff) | medium/low | 1 cada | 2/2 |

Reprodução do que importa (gerada pelo próprio relatório, secção *Reproduzir*):

```bash
curl -sS -D- -X GET 'https://public-firing-range.appspot.com/escape/serverside/escapeHtml/attribute_script?q=%27%3Balert%28%27zqx7f07ff%27%29%3B%2F%2F' | head -40
```

O payload era `';alert('zqx7f07ff');//` e voltou verbatim; a classe é XSS no contexto em que
executa (a sonda `xss` só reporta no contexto html/attr/script detetado). As 44 instâncias
agrupam-se num só achado (dedup por classe+host): o firing range é uma família de páginas com
a mesma falha.

**O que este run ensinou:**

1. O E3 com o perfil deep encontrou a família `/escape/` e `/reflected/` — a ordem do plano
   (por URL) não foi problema com 30 minutos de orçamento.
2. O **OAST não subiu** neste run (`sem domínio no log`) — logo `ssrf` e `cmdi` não correram,
   e a cobertura diz isso. Não é "passou": é "não testado".
3. A métrica `achados_com_evidencia` dizia 1 de 7 (contava só a chave `path`); corrigida para
   contar as mesmas chaves que o portão `reproduces` aceita.

**O que fica por fazer:** o alvo é um alvo de teste público do Google. Falta o mesmo contra
um cliente com formulários reais (é intake, não código).
