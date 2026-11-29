# Fixtures do E3

Gravações fixas usadas por `tests/test_e3.py`. Nenhum teste faz pedidos de rede.

- `http.json` — respostas HTTP no formato do transporte offline (`fixtures/offline/http.json`):
  mapa `path` ou URL completa -> `{status, headers, body, cors_origin?, cors_credentials?}`.
  `status: 0` é a convenção de `_get` para timeout/erro de transporte.
- `e3-nuclei.jsonl` — stdout exacto que `tisme.run("nuclei ...")` devolve em modo offline.

Cenários:

- `confirmed/` — alvo endurecido; nuclei confirma JWT e IDOR/BOLA (classes distintas).
- `headers/` — cabeçalhos/cookies/CORS inseguros, mais variantes HSTS curto, CSP unsafe-inline e CORS refletido.
- `false-positive/` — dois achados que o E3 marca como `proved` mas que o portão `baseline_diff` rejeita
  (resposta igual à baseline: 200 genérico e 500 genérico).
- `timeout/` — alvo sem resposta (`status: 0`); a etapa tem de terminar sem erro.
