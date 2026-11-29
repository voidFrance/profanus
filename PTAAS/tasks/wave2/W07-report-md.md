# W07 — Relatório .md: engine E5 → download na app

Lê `00-contrato.md`. Repo: `/home/teteu/profanus/PTAAS`.

## Problema
O produto promete "artefacto `.md` pronto para IA", mas não há download: `e5_report.py` gera o relatório em
disco e a app não o serve. O ecrã de achado tem um botão "DESCARREGAR .MD" na landing que não corresponde a
nenhum endpoint.

## Possui
`engine/profanus/stages/e5_report.py`, `engine/tests/test_e5.py`, `app/app/api/runs/[id]/report/route.ts`.

## Entregas
1. **Engine:** fixar o formato do relatório (contrato estável, versionado `report: 1`): cabeçalho do run
   (id, alvo, datas, versão do contrato), sumário por severidade, tabela de cobertura, e por achado: título,
   severidade, CWE/CVE, endpoint, confiança, descrição, impacto, correção, evidência com caminho + SHA-256.
   Determinístico (mesma entrada ⇒ bytes iguais, sem timestamps voláteis). Escreve `report.md` em `ctx.workdir`.
   Atualiza `tests/test_e5.py` para provar determinismo e hashes.
2. **App:** `GET /api/runs/[id]/report` — `requireRequestAuth` (read), RLS por org, 404 fora da org, devolve
   `text/markdown; charset=utf-8` com `Content-Disposition: attachment; filename="profanus-<run>-<data>.md"`
   e `Cache-Control: no-store`. Lê `report.md` do diretório de evidências do run (`PROFANUS_EVIDENCE_DIR`),
   validando que o caminho resolvido fica dentro do diretório (path traversal).
3. Se o relatório não existir (run antigo/sem worker): 409 com `{code:"conflict",message:"relatório ainda não gerado"}`.

## Aceitação
- `cd engine && python3 -m pytest -q` verde.
- `curl -i` com cookie de sessão devolve 200 + `text/markdown`; sem cookie 401; run de outra org 404;
  `../` no id não escapa do diretório.
- `npx tsc --noEmit` limpo em `app/`.

## Fora de âmbito
UI de download (W03/W02 ligam o botão), worker (W04).
