"""E5 — o relatório que o cliente recebe: .md (AI-ready), .json e .sarif.

O `.md` é um contrato com o cliente e com a app (download em
`GET /api/runs/<id>/report`): formato versionado `report: 1`, determinístico
(mesma entrada => bytes iguais) e com a prova de cada achado (caminho + SHA-256).
O modo `cliente` (padrão) abre cada achado com causa, impacto, ação para o
desenvolvimento e validação; `PROFANUS_REPORT_MODE=dev` mantém a visão técnica
completa. Os dois modos saem em `.md`, `.json` e `.sarif`.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import shlex
import time
from typing import Any, Iterator

from .. import progress as live
from ..contract import (Context, Coverage, Finding, StageResult, looks_like_set_cookie,
                        prove_file, redact_data, redact_set_cookie, redact_text, redact_url,
                        sha256_file, to_json)
from ..kb import KB

REPORT_VERSION = 1
SEVERITIES = ("critical", "high", "medium", "low", "info")
RANK = {name: idx for idx, name in enumerate(SEVERITIES)}

LEVEL = {"critical": "error", "high": "error", "medium": "warning", "low": "note", "info": "note"}
REMEDIATION = {
    "CWE-79": "Codificar a saída no contexto (HTML/atributo/JS) e aplicar CSP sem 'unsafe-inline'.",
    "CWE-89": "Consultas parametrizadas; nunca concatenar entrada em SQL.",
    "CWE-1021": "Enviar X-Frame-Options: DENY (ou CSP frame-ancestors 'none').",
    "CWE-693": "CSP explícita e headers de proteção ativos por omissão.",
    "CWE-614": "Cookie com Secure, HttpOnly e SameSite=Lax ou Strict.",
    "CWE-319": "HSTS: max-age >= 15552000; includeSubDomains.",
    "CWE-942": "CORS com origem explícita; '*' nunca com credenciais.",
    "CWE-200": "Remover Server/X-Powered-By ou reduzir à versão major.",
}

_SHA256_RE = re.compile(r"^[0-9a-fA-F]{64}$")
_PATH_KEYS = ("path", "evidence_path", "response_path", "file")
_DEV_VALUES = frozenset({"dev", "development", "desenvolvimento"})


def _report_mode() -> str:
    """Modo do laudo: `dev` (técnico) ou `cliente` (direto, acionável).

    `PROFANUS_REPORT_MODE` manda. Sem ele, `PROFANUS_ENV`/`NODE_ENV` com valor
    de desenvolvimento ligam o modo dev; produção e omissão usam `cliente`.
    """
    explicit = os.environ.get("PROFANUS_REPORT_MODE")
    if explicit is not None and explicit.strip():
        return "dev" if explicit.strip().lower() in _DEV_VALUES else "cliente"
    if str(os.environ.get("PROFANUS_DEV") or "").strip().lower() in ("1", "true", "sim", "yes"):
        return "dev"
    for key in ("PROFANUS_ENV", "NODE_ENV"):
        value = str(os.environ.get(key) or "").strip().lower()
        if value in _DEV_VALUES:
            return "dev"
        if value:
            return "cliente"
    return "cliente"


def _is_cookie_finding(f: Finding) -> bool:
    return f.title.startswith("Cookie sem ") or bool(
        {"CWE-614", "CWE-1004", "CWE-1275"}.intersection(f.cwe or []))


def _safe_payload(f: Finding) -> str:
    """Payload para o relatorio: o Set-Cookie de um achado de cookie nao leva o valor."""
    payload = str(f.payload or "")
    if _is_cookie_finding(f) or looks_like_set_cookie(payload):
        return redact_set_cookie(payload)
    return redact_text(payload)


def _finding_json(f: Finding) -> dict[str, Any]:
    """Finding serializavel sem Cookie/Authorization/Set-Cookie/tokens de sessao."""
    raw_payload = str(f.payload or "")
    cookie_payload = _is_cookie_finding(f) or looks_like_set_cookie(raw_payload)
    data = redact_data(to_json(f))
    if isinstance(data, dict) and cookie_payload:
        # A redacao generica (`sid=***`) nao pode comer os atributos antes de os
        # separarmos: o Set-Cookie sai do valor original, so com nome/flags.
        data["payload"] = redact_set_cookie(raw_payload)
    return data


def _repro(f: Finding) -> str:
    w = getattr(f, "witness", None)
    if w is not None:
        try:
            return w.curl()
        except Exception:                       # noqa: BLE001 — cai no curl simples
            pass
    # Fallback: tudo citado. O metodo nao entra aqui (GET implicito), mas URL e payload
    # passam por shlex.quote para um `'` no alvo nao partir o comando.
    url = redact_url(f.endpoint or "<endpoint>")
    payload = _safe_payload(f)
    if payload:
        sep = "&" if "?" in url else "?"
        url = url + sep + payload.lstrip("?&")
    return "curl -sS -D- " + shlex.quote(url) + " | head -40"


def _sha256(s: str) -> str:
    return hashlib.sha256(s.encode("utf-8", "replace")).hexdigest()


def _one_line(value: Any, limit: int = 0) -> str:
    """Uma linha segura para tabela Markdown (sem `|` cru nem saltos de linha)."""
    text = " ".join(str(value if value is not None else "").split())
    text = text.replace("|", "\\|")
    return text[:limit] if limit else text


def _yaml_scalar(value: str) -> str:
    """Escalar YAML simples: mantém `x.test` legível, cita só quando é preciso."""
    if not value or value == "-":
        return '"' + value + '"'
    if re.fullmatch(r"[A-Za-z0-9._/@:+~-]+", value):
        return value
    return json.dumps(value, ensure_ascii=False)


def _stamp(ctx: Context, *keys: str) -> str:
    """Data fornecida pelo runner (nunca `now()`: relatório tem de ser determinístico)."""
    for key in keys:
        value = ctx.state.get(key)
        if value:
            return str(value)
    return "-"


# O lastro da classe entra na ordem. Regra, em degraus de severidade:
#   classe com >=5 CVE(s) explorada(s) no mundo real (KEV) vale -1.5
#   classe com >=1 vale -0.5
# Ou seja: exploracao comprovada pesa mais do que um degrau de severidade e
# menos do que dois. Medido no grafo em 02/12/2026: CWE-918 tem 28 CVEs
# exploradas, CWE-79 tem 34, CWE-601 tem 2, CWE-614 e CWE-1004 tem zero.
_BONUS_FORTE = 1.5
_BONUS_MEDIA = 0.5


def _lastro_bonus(f: Finding) -> float:
    kb = KB.get()
    if not (kb and f.cwe):
        return 0.0
    try:
        lastro = kb.lastro(f.cwe[0])
    except Exception:  # noqa: BLE001 - grafo estranho nao derruba o relatorio
        return 0.0
    if lastro["exploradas"] >= 5:
        return _BONUS_FORTE
    if lastro["exploradas"] >= 1:
        return _BONUS_MEDIA
    return 0.0


def _sorted(findings: list[Finding]) -> list[Finding]:
    """Severidade manda, mas o lastro da classe pode subir o achado.

    Uma falha de classe com exploracao real (KEV) e mais acionavel do que a
    mesma severidade numa classe nunca explorada. Desempate: CVSS, depois
    id e titulo (o relatorio tem de ser deterministico).
    """
    return sorted(
        findings,
        key=lambda f: (
            RANK.get(f.severity, len(SEVERITIES)) - _lastro_bonus(f),
            -float(f.cvss or 0.0),
            f.id or "",
            f.title or "",
        ),
    )


def _counts(findings: list[Finding]) -> dict[str, int]:
    return {sev: sum(1 for f in findings if f.severity == sev) for sev in SEVERITIES}


def _severity_label(sev: str) -> str:
    return {"critical": "crítica", "high": "alta", "medium": "média",
            "low": "baixa", "info": "informativa"}.get(sev, sev)


def _front_matter(ctx: Context, findings: list[Finding]) -> str:
    tools = ctx.state.get("tools") or {}
    contract = str(ctx.state.get("contract_version", "1"))
    lines = [
        "---",
        "report: " + str(REPORT_VERSION),
        'contrato: "' + contract + '"',
        "run: " + _yaml_scalar(str(ctx.run_id)),
        "alvo: " + _yaml_scalar(str(ctx.asset.value)),
        "tipo: " + _yaml_scalar(str(ctx.asset.kind)),
        "inicio: " + _yaml_scalar(_stamp(ctx, "started", "started_at", "inicio")),
        "fim: " + _yaml_scalar(_stamp(ctx, "finished", "finished_at", "fim")),
        "plano: " + _yaml_scalar(str(ctx.state.get("plan", "e0,e1,e2,e3,e4,e5"))),
        "achados: " + str(len(findings)),
        "modo: " + _report_mode(),
        "ferramentas:",
    ]
    rendered = ["  " + _yaml_scalar(str(k)) + ": " + _yaml_scalar(str(v))
                for k, v in sorted(tools.items())]
    lines += rendered or ["  {}"]
    lines += [
        "hashes:",
        '  achados: "' + _sha256("|".join(f.id + f.title for f in findings)) + '"',
        "---",
        "",
    ]
    return "\n".join(lines)


def _header(ctx: Context) -> str:
    rows = [
        "| campo | valor |",
        "|---|---|",
        "| Run | `" + _one_line(ctx.run_id) + "` |",
        "| Alvo | `" + _one_line(ctx.asset.kind) + "` `" + _one_line(ctx.asset.value) + "` |",
        "| Início | " + _one_line(_stamp(ctx, "started", "started_at", "inicio")) + " |",
        "| Fim | " + _one_line(_stamp(ctx, "finished", "finished_at", "fim")) + " |",
        "| Contrato | " + _one_line(ctx.state.get("contract_version", "1")) + " |",
        "| Formato | report " + str(REPORT_VERSION) + " |",
        "| Modo | " + ("desenvolvimento (dev)" if _report_mode() == "dev" else "cliente") + " |",
    ]
    return "\n".join(rows)


def _severity_table(findings: list[Finding]) -> str:
    counts = _counts(findings)
    rows = ["| severidade | achados |", "|---|---:|"]
    rows += ["| " + sev + " | " + str(counts[sev]) + " |" for sev in SEVERITIES]
    rows.append("| **total** | **" + str(len(findings)) + "** |")
    return "\n".join(rows)


def _summary(ctx: Context, findings: list[Finding]) -> str:
    counts = _counts(findings)
    if not findings:
        return (
            "Nenhum achado sobreviveu aos sete portões de confirmação. Isso é um resultado, não um certificado:\n"
            "a tabela de cobertura abaixo diz exatamente o que foi testado.\n"
        )
    top = _sorted(findings)[0]
    return (
        str(len(findings)) + " achados confirmados, " + str(counts["critical"]) + " críticos e "
        + str(counts["high"]) + " altos.\n"
        "Cada achado abaixo tem evidência guardada e um comando para reproduzir: se o cliente não reproduzir,\n"
        "o achado está errado e nós queremos saber.\n\n"
        "Começar por **" + top.id + " — " + redact_text(top.title) + "** (" + top.severity + ", "
        + str(top.cvss) + "): " + (redact_url(top.endpoint) or "sem endpoint")
        + ". Correção: " + _remediation(top) + "\n"
    )


def _summary_cliente(ctx: Context, findings: list[Finding]) -> str:
    """Resumo sem jargão: o que decidir e o que pedir ao desenvolvimento."""
    counts = _counts(findings)
    if not findings:
        return (
            "Nenhum achado confirmado neste run. Isso não é um certificado: "
            "a seção de cobertura mostra o que foi e o que não foi testado.\n"
        )
    top = _sorted(findings)[0]
    return (
        str(len(findings)) + " achados confirmados: " + str(counts["critical"]) + " críticos, "
        + str(counts["high"]) + " altos, " + str(counts["medium"]) + " médios e "
        + str(counts["low"]) + " baixos.\n"
        "Prioridade: **" + top.id + " — " + redact_text(top.title) + "** (" + _severity_label(top.severity)
        + "). Cada achado abaixo explica por que o problema acontece, o impacto e o que o "
        "desenvolvimento precisa fazer; as evidências e os comandos ficam nos detalhes técnicos.\n"
    )


def _coverage_matrix(ctx: Context) -> str:
    """Cobertura por classe: aplicavel, testado, achados, estado. Passou so se um teste correu."""
    rows = list(ctx.state.get("coverage_rows") or [])
    if not rows:
        return "_Nenhum plano de ataque registado neste run (estágio E3 sem E1)._"
    out = ["| classe | aplicável | testado | achados | estado |", "|---|---:|---:|---:|---|"]
    for r in rows:
        out.append("| " + r.cls + " | " + str(r.applicable) + " | " + str(r.tested) + " | "
                   + str(r.failed) + " | " + _one_line(r.state() + (" — " + r.note if r.note else ""))
                   + " |")
    tested = sum(1 for r in rows if r.tested > 0 and not r.na)
    out.append("")
    out.append("_%d de %d classes com teste, %d achados._" % (tested, len(rows), sum(r.failed for r in rows)))
    return "\n".join(out)


def _coverage_table(ctx: Context, e5_result: StageResult | None = None) -> str:
    rows = ["| etapa | ferramenta | testado | saltado | nota |", "|---|---|---|---|---|"]
    for name in ("e0", "e1", "e2", "e3", "e4", "e5"):
        stage_result = e5_result if (name == "e5" and e5_result is not None) else ctx.state.get(name)
        coverage = list(getattr(stage_result, "coverage", None) or [])
        if not coverage:
            rows.append("| " + name + " | - | 0 | 0 | etapa não correu |")
            continue
        for c in coverage:
            rows.append(
                "| " + name + " | " + (_one_line(c.tool) or "-") + " | " + str(c.tested) + " | "
                + str(c.skipped) + " | " + _one_line(c.note) + " |"
            )
    return "\n".join(rows)


def _iter_evidence_paths(value: Any, depth: int = 0) -> Iterator[tuple[str, Any]]:
    """Percorre a evidência do achado e devolve (caminho, sha256 registado)."""
    if depth > 4:
        return
    if isinstance(value, dict):
        for key in _PATH_KEYS:
            path = value.get(key)
            if isinstance(path, str) and path.strip():
                yield path.strip(), value.get("sha256")
        for key, child in value.items():
            if key in ("headers", "request") or key in _PATH_KEYS:
                continue
            if isinstance(child, (dict, list, tuple)):
                yield from _iter_evidence_paths(child, depth + 1)
    elif isinstance(value, (list, tuple)):
        for item in value[:50]:
            yield from _iter_evidence_paths(item, depth + 1)


def _display_path(ctx: Context, path: str) -> str:
    """Caminho relativo ao workdir (determinístico); absoluto só se estiver fora."""
    if not os.path.isabs(path):
        return path.replace(os.sep, "/")
    root = os.path.abspath(ctx.workdir)
    absolute = os.path.abspath(path)
    relative = os.path.relpath(absolute, root)
    if relative == ".." or relative.startswith(".." + os.sep):
        return absolute.replace(os.sep, "/")
    return relative.replace(os.sep, "/")


def _digest(ctx: Context, path: str, recorded: Any) -> str:
    """SHA-256 do ficheiro em disco; cai para o digest registado se o ficheiro faltar."""
    candidates = [path] if os.path.isabs(path) else [os.path.join(ctx.workdir, path), path]
    for candidate in candidates:
        if os.path.isfile(candidate):
            try:
                return sha256_file(candidate)
            except OSError:
                break
    if isinstance(recorded, str) and _SHA256_RE.match(recorded.strip()):
        return recorded.strip().lower()
    return "-"


def _evidence_table(ctx: Context, f: Finding) -> str:
    rows = ["| ficheiro | sha256 |", "|---|---|"]
    seen: set[str] = set()
    for raw_path, recorded in _iter_evidence_paths(f.evidence):
        shown = _display_path(ctx, raw_path)
        if shown in seen:
            continue
        seen.add(shown)
        rows.append("| `" + _one_line(shown) + "` | `" + _digest(ctx, raw_path, recorded) + "` |")
    if len(rows) == 2:
        rows.append("| (sem ficheiro de evidência registado) | - |")
    return "\n".join(rows)


def _proof_line(f: Finding) -> str:
    """Diz em uma linha como o achado foi provado (e se o controlo fechou a porta)."""
    w = getattr(f, "witness", None)
    v = getattr(f, "verdict", None)
    if w is None:
        return ("por " + (f.proof or "template")) if (f.proof or "") != "witness" else "sem testemunho"
    base = "testemunho reexecutado " + str(getattr(v, "samples", w.samples or 2)) + "x (" + w.verifier + ")"
    if v is not None and getattr(v, "reason", ""):
        base += " — " + redact_text(v.reason)
    if w.control:
        base += "; controlo negativo presente"
    return base


def _description(f: Finding) -> str:
    for key in ("description", "desc"):
        value = f.evidence.get(key)
        if value:
            return redact_text(str(value))
    return ("Achado confirmado no estágio " + (f.stage or "?")
            + "; o título e a evidência abaixo descrevem o comportamento observado.")


def _impact(f: Finding) -> str:
    return ("confirmado no alvo" if f.reachability == "proved" else
            "componente exposto no caminho de execução" if f.reachability == "exposed" else
            "dependência, sem prova de execução")


# Guia de leitura para quem não é especialista e para o time que vai corrigir.
# Cada entrada separa causa provável, impacto de negócio, ação e critério de aceite.
GUIA = {
    "versao": {
        "causa": "O componente {componente} {versao} está dentro da faixa afetada por {cve}.",
        "impacto": "A versão exposta pode conter a vulnerabilidade {cve}; a exploração pode comprometer o serviço e os dados que ele trata.",
        "desenvolvimento": "Atualizar {componente} para {correcao} ou superior e revisar as notas do fornecedor; se não houver correção, aplicar a mitigação indicada por ele.",
        "validacao": "Confirmar a versão instalada e reexecutar a varredura; o achado só fecha quando a versão estiver fora da faixa afetada e a evidência for atualizada.",
    },
    "csp": {
        "causa": "A resposta não define Content-Security-Policy, então o navegador não recebe regras sobre quais origens podem fornecer scripts e outros recursos.",
        "impacto": "Sem essa barreira, uma injeção de script tem mais chance de executar no navegador, podendo ler dados da página ou agir em nome do usuário.",
        "desenvolvimento": "Definir CSP no proxy/CDN/framework, preferencialmente começando em Report-Only; remover 'unsafe-inline', usar nonces/hashes e cobrir as origens reais da aplicação.",
        "validacao": "As respostas HTML devem trazer Content-Security-Policy, sem erros de console e sem permitir origens não confiáveis.",
    },
    "frame": {
        "causa": "A resposta não envia X-Frame-Options nem CSP frame-ancestors, então a página pode ser embutida por outro site.",
        "impacto": "Um site terceiro pode tentar clickjacking, sobrepondo a interface e induzindo cliques em ações autenticadas.",
        "desenvolvimento": "Configurar `Content-Security-Policy: frame-ancestors 'none'` (ou a origem estritamente necessária) e manter `X-Frame-Options: DENY` para navegadores legados.",
        "validacao": "A página não deve carregar em iframe de origem não autorizada e os headers anti-framing devem estar presentes.",
    },
    "referrer": {
        "causa": "A resposta não envia Referrer-Policy, então o navegador pode repassar a URL completa ao navegar para outro site.",
        "impacto": "Endereços e parâmetros internos podem vazar para terceiros; se houver dados sensíveis na query string, o vazamento pode ser maior.",
        "desenvolvimento": "Configurar `Referrer-Policy: strict-origin-when-cross-origin` (ou `no-referrer`) no proxy/framework e revisar links que carregam dados sensíveis na URL.",
        "validacao": "A resposta deve conter Referrer-Policy e a navegação externa deve enviar apenas a origem, ou nada, conforme a política.",
    },
    "nosniff": {
        "causa": "A resposta não envia X-Content-Type-Options: nosniff, permitindo que o navegador tente inferir o tipo do conteúdo.",
        "impacto": "Conteúdo servido com tipo incorreto pode ser interpretado como script ou estilo, aumentando o risco de execução indevida.",
        "desenvolvimento": "Adicionar `X-Content-Type-Options: nosniff` em todas as respostas e corrigir o Content-Type dos arquivos e endpoints.",
        "validacao": "O header deve estar presente e os recursos devem manter o Content-Type correto.",
    },
    "hsts": {
        "causa": "A resposta HTTPS não envia Strict-Transport-Security.",
        "impacto": "Em redes hostis, o navegador pode aceitar uma primeira conexão HTTP e permitir downgrade ou interceptação.",
        "desenvolvimento": "Ativar HSTS com `max-age >= 15552000; includeSubDomains` depois de confirmar que todos os subdomínios usam HTTPS; avaliar preload.",
        "validacao": "A resposta HTTPS deve trazer Strict-Transport-Security e HTTP deve redirecionar para HTTPS.",
    },
    "cors": {
        "causa": "A política CORS permite origens, métodos ou cabeçalhos além do necessário, ou reflete a origem do pedido.",
        "impacto": "Um site terceiro pode tentar ler respostas autenticadas, expondo dados do usuário no navegador.",
        "desenvolvimento": "Restringir Allow-Origin a origens explícitas, evitar `*` com credenciais e validar métodos e cabeçalhos permitidos.",
        "validacao": "Origem não confiável deve ser bloqueada e a origem legítima deve continuar funcionando.",
    },
    "cookie": {
        "causa": "Cookies de sessão ou de estado não têm os atributos de proteção esperados.",
        "impacto": "Cookies podem ser lidos por script, enviados em HTTP ou em contexto cross-site, facilitando roubo ou sequestro de sessão.",
        "desenvolvimento": "Marcar cookies sensíveis com Secure, HttpOnly e SameSite=Lax/Strict e revisar Domain/Path.",
        "validacao": "Set-Cookie deve trazer os atributos e o fluxo de login deve continuar íntegro.",
    },
    "xss": {
        "causa": "Entrada do usuário chega à resposta sem codificação ou sanitização adequada ao contexto.",
        "impacto": "Script pode executar no navegador da vítima, permitindo ações em nome dela e leitura de dados da página.",
        "desenvolvimento": "Codificar a saída no contexto (HTML/atributo/JS/URL), sanitizar HTML rico com allowlist e eliminar sinks perigosos.",
        "validacao": "Repetir o payload e variações de contexto; a resposta não pode executar script e deve preservar a funcionalidade.",
    },
    "sqli": {
        "causa": "Entrada é usada na montagem de consulta sem parametrização.",
        "impacto": "Pode permitir leitura ou alteração indevida de dados, bypass de autenticação e comprometimento do banco.",
        "desenvolvimento": "Usar consultas parametrizadas/ORM com bind, revisar procedures e remover concatenação de entrada.",
        "validacao": "Reexecutar o teste e confirmar ausência de erro, atraso ou diferença de resposta; adicionar teste de regressão no endpoint.",
    },
    "path": {
        "causa": "Caminho de arquivo é montado com entrada sem normalização e allowlist.",
        "impacto": "Pode permitir leitura de arquivos fora do diretório previsto, expondo configuração e segredos.",
        "desenvolvimento": "Validar identificadores, canonicalizar o caminho e garantir que o resultado permanece no diretório permitido; nunca concatenar entrada.",
        "validacao": "Testar ../ e variações; qualquer acesso fora do diretório deve ser negado.",
    },
    "cmdi": {
        "causa": "Entrada chega a um comando de sistema sem API segura ou escape adequado.",
        "impacto": "Pode permitir execução de comandos no servidor, comprometendo aplicação e dados.",
        "desenvolvimento": "Evitar shell, usar APIs com argumentos separados e allowlist; nunca concatenar entrada em comando.",
        "validacao": "Reexecutar o payload e confirmar que não há execução nem efeito colateral.",
    },
    "ssrf": {
        "causa": "O servidor busca URL ou destino controlado pelo usuário sem validar esquema, host e IP.",
        "impacto": "Pode alcançar serviços internos e metadados de nuvem, expondo credenciais e dados privados.",
        "desenvolvimento": "Aplicar allowlist de destinos, bloquear IPs privados/link-local, revalidar redirects e isolar a saída de rede.",
        "validacao": "Testar destinos internos e redirects; apenas destinos permitidos devem ser alcançados.",
    },
    "redirect": {
        "causa": "O destino de redirecionamento é aceito sem validação.",
        "impacto": "Pode facilitar phishing e roubo de tokens em fluxos de autenticação.",
        "desenvolvimento": "Usar caminhos relativos ou allowlist de destinos; não refletir URL absoluta recebida do usuário.",
        "validacao": "Testar destinos externos e variações; redirecionamento não autorizado deve ser recusado.",
    },
    "csrf": {
        "causa": "Ação de estado não exige token nem verificação de origem.",
        "impacto": "Um site terceiro pode disparar ações usando a sessão da vítima.",
        "desenvolvimento": "Exigir token CSRF por sessão/formulário, validar Origin/Sec-Fetch-Site e usar cookies SameSite.",
        "validacao": "Requisição cross-site deve falhar e o fluxo legítimo deve continuar funcionando.",
    },
    "acesso": {
        "causa": "A autorização não é verificada no servidor para o recurso ou ação.",
        "impacto": "Um usuário pode acessar ou alterar dados de outro usuário ou tenant.",
        "desenvolvimento": "Aplicar checagem de autorização por objeto/ação no servidor, negando por padrão e testando isolamento entre tenants.",
        "validacao": "Repetir com dois usuários/tenants; acesso cruzado deve retornar 403 ou 404.",
    },
    "rate": {
        "causa": "Endpoint sensível não limita tentativas nem abuso de recursos.",
        "impacto": "Pode permitir força bruta, enumeração e degradação do serviço.",
        "desenvolvimento": "Aplicar rate limit por conta/IP com resposta 429 e Retry-After, sem revelar existência de conta.",
        "validacao": "Exceder o limite deve retornar 429 e o bloqueio deve ser mantido pelo período configurado.",
    },
    "generico": {
        "causa": "A resposta observada não aplica a proteção esperada para esta classe; a causa no código precisa ser confirmada no componente indicado.",
        "impacto": "A falha pode comprometer a confidencialidade, a integridade ou a disponibilidade do serviço, conforme o contexto do endpoint.",
        "desenvolvimento": "Usar a evidência e a reprodução para localizar o ponto de entrada/saída, aplicar a correção indicada e cobrir o caso com teste de regressão.",
        "validacao": "Reexecutar o mesmo teste e confirmar que o comportamento não ocorre mais, mantendo a nova evidência no ticket.",
    },
}


def _guia_key(f: Finding) -> str:
    title = (f.title or "").lower()
    if f.evidence.get("version_status") == "versao_desatualizada" or f.fixed_version:
        return "versao"
    if "referrer-policy" in title:
        return "referrer"
    if "x-content-type-options" in title or "nosniff" in title:
        return "nosniff"
    if "anti-framing" in title or "x-frame" in title or "frame-ancestors" in title:
        return "frame"
    if "content-security-policy" in title or "csp" in title:
        return "csp"
    if "cors" in title:
        return "cors"
    if "hsts" in title or "strict-transport" in title:
        return "hsts"
    if "cookie" in title:
        return "cookie"
    return {
        "CWE-79": "xss", "CWE-89": "sqli", "CWE-22": "path", "CWE-78": "cmdi",
        "CWE-918": "ssrf", "CWE-601": "redirect", "CWE-352": "csrf",
        "CWE-863": "acesso", "CWE-285": "acesso", "CWE-639": "acesso",
        "CWE-307": "rate",
    }.get(f.cwe[0] if f.cwe else "", "generico")


def _guia(f: Finding) -> dict[str, str]:
    """Causa, impacto e ação para o desenvolvimento, sem inventar causa raiz."""
    key = _guia_key(f)
    if key != "versao":
        return dict(GUIA[key])
    componente = redact_text(str(f.evidence.get("component") or "componente"))
    versao = redact_text(str(f.evidence.get("version") or "versão detectada"))
    correcao = redact_text(f.fixed_version or "a versão corrigida indicada pelo fornecedor")
    cve = ", ".join(f.cve) or "a vulnerabilidade identificada"
    return {k: v.format(componente=componente, versao=versao, correcao=correcao, cve=cve)
            for k, v in GUIA[key].items()}


def _remediation(f: Finding) -> str:
    cwe = f.cwe[0] if f.cwe else ""
    title = (f.title or "").lower()
    especifica = ""
    if "referrer-policy" in title:
        especifica = "Definir Referrer-Policy: strict-origin-when-cross-origin (ou no-referrer) no proxy/framework."
    elif "x-content-type-options" in title or "nosniff" in title:
        especifica = "Enviar X-Content-Type-Options: nosniff em todas as respostas e corrigir o Content-Type."
    elif "anti-framing" in title or "x-frame" in title or "frame-ancestors" in title:
        especifica = "Enviar X-Frame-Options: DENY (ou CSP frame-ancestors 'none')."
    elif "content-security-policy" in title or "csp" in title:
        especifica = "Definir CSP explícita no proxy/CDN/framework, sem 'unsafe-inline', com nonces/hashes."
    elif "hsts" in title or "strict-transport" in title:
        especifica = "Ativar HSTS: max-age >= 15552000; includeSubDomains, após validar HTTPS em todos os subdomínios."
    elif "cors" in title:
        especifica = "Restringir CORS a origens explícitas; '*' nunca com credenciais."
    elif "cookie" in title:
        especifica = "Cookies sensíveis com Secure, HttpOnly e SameSite=Lax ou Strict."
    if especifica:
        text = f.remediation or especifica
    else:
        kb = KB.get()
        text = (f.remediation or REMEDIATION.get(cwe, "")
                or (kb.fix(cwe) if kb and cwe else "") or "Ver a referência do CWE")
    if f.cwe and f.cwe[0].startswith("CWE-"):
        text += " — https://cwe.mitre.org/data/definitions/" + f.cwe[0].split("-")[1] + ".html"
    return text


def _lastro_line(cwe: str, lastro: dict) -> str:
    """Uma linha que diz quanto a classe vale de facto, nao so que existe."""
    return ("**Lastro da classe (%s): %s** - %d CVE(s) classificada(s) nela, %d explorada(s) "
            "no mundo real (KEV), %d relato(s) de HackerOne, %d CAPEC."
            % (cwe, lastro.get("nivel") or "sem caso", lastro.get("cves") or 0,
               lastro.get("exploradas") or 0, lastro.get("relatos") or 0,
               lastro.get("capecs") or 0))


def _kb_lines(f: Finding) -> list[str]:
    """A perna azul do achado, do grafo: que técnica o explora, o que o detectaria, que controle falhou."""
    kb = KB.get()
    cwe = f.cwe[0] if f.cwe else ""
    c = kb.cwe(cwe, cve=(f.cve or [None])[0]) if kb and cwe else None
    if not c:
        return []
    out: list[str] = []
    lastro = kb.lastro(cwe)
    if lastro["cves"] or lastro["relatos"] or lastro["capecs"]:
        out.append(_lastro_line(cwe, lastro))
    x = f.evidence.get("kb") if isinstance(f.evidence.get("kb"), dict) else None
    if x and (x.get("maturity") or x.get("tools")):
        bits = [f"maturidade `{x.get('maturity')}`"] if x.get("maturity") else []
        if x.get("kev"):
            bits.insert(0, "no KEV (explorado a sério)")
        if x.get("epss") is not None:
            bits.append(f"EPSS {float(x['epss']):.3f}")
        if x.get("tools"):
            bits.append("ferramentas: " + ", ".join(x["tools"][:4]))
        out.append("**Exploração conhecida:** " + "; ".join(bits))
    if c["techniques"]:
        out.append("**Exploração (ATT&CK):** " + "; ".join(f"{i} {n}" for i, n in c["techniques"][:3]))
    detect: list[str] = []
    if c["sigma"]:
        detect.append(f"Sigma ({c.get('sigma_total') or len(c['sigma'])} regra(s), p.ex. {c['sigma'][0][1]!r})")
    if c["car"]:
        detect.append("CAR (" + ", ".join(n for _, n in c["car"][:2]) + ")")
    if c["det"]:
        detect.append("estratégia ATT\u0026CK " + ", ".join(i for i, _ in c["det"][:2]))
    if detect:
        out.append("**Detecção (blue team):** " + "; ".join(detect)
                   + ((" — canal: " + "; ".join(c["logs"][:2])) if c["logs"] else ""))
    ctrl: list[str] = []
    if c["nist"]:
        ctrl.append("NIST 800-53 " + "; ".join(f"{i.replace('NIST-', '')} {n}" for i, n in c["nist"][:3]))
    if c["d3fend"]:
        ctrl.append("D3FEND " + ", ".join(i for i, _ in c["d3fend"][:3]))
    if c["attack_mitigations"]:
        ctrl.append("ATT\u0026CK " + ", ".join(i for i, _ in c["attack_mitigations"][:2]))
    if ctrl:
        out.append("**Controles:** " + "; ".join(ctrl))
    return out


def _esc_html(value: Any) -> str:
    return (str(value if value is not None else "")
            .replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;"))


def _fence(text: str, lang: str = "") -> list[str]:
    runs = re.findall(r"`+", text or "")
    ticks = "`" * max(3, (max((len(r) for r in runs), default=2) + 1))
    return [ticks + lang, text, ticks]


def _finding_md(ctx: Context, f: Finding) -> str:
    kb_lines = _kb_lines(f)
    out = [
        "### " + f.id + " — " + _esc_html(redact_text(f.title)), "",
        "- **Severidade:** " + f.severity + " (CVSS " + str(f.cvss) + ")",
        "- **Confiança:** " + f.confidence,
        "- **Prova:** " + _proof_line(f),
        "- **CWE:** " + (", ".join(f.cwe) or "-"),
        "- **CVE:** " + (", ".join(f.cve) or "-"),
        "- **Endpoint:** " + (redact_url(f.endpoint) or "-"),
    ]
    if f.instances and len(f.instances) > 1:
        out.append("- **Instâncias:** " + str(len(f.instances)) + " ("
                   + ", ".join(redact_url(i) for i in f.instances[:5]) + ")")
    if f.fixed_version:
        out.append("- **Versão corrigida:** " + f.fixed_version)
    out += [
        "",
        "**Descrição:** " + _description(f), "",
        "**Diagnóstico técnico:** estágio " + (f.stage or "?") + "; " + _proof_line(f)
        + "; " + _impact(f) + ".", "",
        "**Impacto:** " + _impact(f), "",
        "**Correção:** " + _remediation(f), "",
        *kb_lines, *([""] if kb_lines else []),
        "**Evidência:**", "",
        *_fence(str(redact_data(f.evidence.get("request", "(ver ficheiro de evidência)")))[:1200], "http"), "",
        _evidence_table(ctx, f), "",
        "**Reproduzir:**", "",
        *_fence(_repro(f), "bash"), "",
    ]
    if f.references:
        out.append("**Referências:** " + ", ".join(f.references))
        out.append("")
    return "\n".join(out)


def _finding_md_cliente(ctx: Context, f: Finding) -> str:
    """Leitura direta para o cliente; o detalhe técnico fica recolhido para o dev."""
    guia = _guia(f)
    sev = _severity_label(f.severity)
    kb_lines = _kb_lines(f)
    out = [
        "### " + f.id + " — " + _esc_html(redact_text(f.title)), "",
        "- **Severidade:** " + sev + " (CVSS " + str(f.cvss) + ")",
        "- **Onde:** " + (redact_url(f.endpoint) or "sem endpoint"), "",
        "**Descrição:** " + _description(f), "",
        "**Por que isso acontece:** " + guia["causa"], "",
        "**Impacto para o negócio:** " + guia["impacto"], "",
        "**Para o desenvolvimento:** " + guia["desenvolvimento"], "",
        "**Correção:** " + _remediation(f), "",
        "**Como validar a correção:** " + guia["validacao"], "",
        "<details>",
        "<summary>Detalhes técnicos, evidências e reprodução</summary>", "",
        "- **Confiança:** " + f.confidence,
        "- **Prova:** " + _proof_line(f),
        "- **Impacto:** " + _impact(f),
        "- **CWE:** " + (", ".join(f.cwe) or "-"),
        "- **CVE:** " + (", ".join(f.cve) or "-"),
        "- **Endpoint:** " + (redact_url(f.endpoint) or "-"),
    ]
    if f.instances and len(f.instances) > 1:
        out.append("- **Instâncias:** " + str(len(f.instances)) + " ("
                   + ", ".join(redact_url(i) for i in f.instances[:5]) + ")")
    if f.fixed_version:
        out.append("- **Versão corrigida:** " + f.fixed_version)
    out += ["", *kb_lines, *([""] if kb_lines else []),
            "**Evidência:**", "",
            *_fence(str(redact_data(f.evidence.get("request", "(ver ficheiro de evidência)")))[:1200], "http"), "",
            _evidence_table(ctx, f), "",
            "**Reproduzir:**", "",
            *_fence(_repro(f), "bash"), ""]
    if f.references:
        out.append("**Referências:** " + ", ".join(f.references))
        out.append("")
    out += ["</details>", ""]
    return "\n".join(out)


METHOD = """## Metodologia

Regra do motor: **um achado só existe quando o seu `Witness` volta a passar.** Cada achado traz o pedido
que o prova (o comando `curl` é o mesmo que o motor reexecutou, 2 de 2 vezes) e o **pedido de controlo**
que tinha de falhar — sem controlo negativo, uma comparação entre duas respostas não prova nada.

1. **Recon passivo** (subfinder, dnsx, httpx): inventário de hosts e do que cada um declara ser.
2. **Superfície** (katana, robots/sitemap, descoberta de spec, ffuf calibrado): endpoints e parâmetros reais.
3. **Vulnerabilidades conhecidas**: SBOM quando há, senão fingerprint -> CPE por faixa -> secrag (CVE/KEV/EPSS) -> prova com template.
4. **Classes de falha**: cabeçalhos/CORS/cookies saem do mesmo GET; o plano do E1.5 ataca cada
   parâmetro (reflexão) e cada parâmetro de destino (open redirect); nuclei cobre CVEs e exposições.
5. **Confirmação**: supressão, dedup, alcançabilidade, faixa CPE, OAST, **replay do testemunho 2/2 com
   controlo 0/2**, baseline e reprodutibilidade. Um achado sem testemunho é marcado como 'por template'.
6. **Cobertura honesta**: a tabela por classe diz *Testado*, *Não aplicável* ou *Não testado* — uma
   classe não testada nunca aparece como limpa.
7. **Relatório**: só o que passou; severidade limitada pelo contexto (CVSS 9.8 num componente não exposto não é crítico).

O que este relatório **não** promete: cobertura total das CVEs conhecidas. Só 6,2% das CVEs dos produtos mais comuns
têm template público; o que não tem prova sai como "por versão" e está marcado como tal.
"""


def _kb_status() -> dict[str, Any]:
    """Estado operacional do grafo para o laudo: consultado ou degradado, com motivo."""
    kb = KB.get()
    if kb is None:
        return {
            "consultado": False,
            "degradado": True,
            "motivo": KB.erro() or "graph.json não encontrado em PROFANUS_KB nem nos caminhos padrão",
            "nos": 0,
            "arestas": 0,
        }
    s = kb.summary()
    return {
        "consultado": True,
        "degradado": False,
        "caminho": s["path"],
        "nos": s["nodes"],
        "arestas": s["edges"],
        "nos_conhecimento": s.get("conhecimento") or s["nodes"],
        "trechos": s.get("trechos") or 0,
    }


def _kb_note(status: dict[str, Any] | None = None, mode: str = "cliente") -> str:
    """A secção que diz com que base o relatório foi cruzado (e com que números)."""
    s = status if status is not None else _kb_status()
    if not s.get("consultado"):
        return ("\n## Base de conhecimento\n\n**Base de conhecimento:** análise degradada — "
                + str(s.get("motivo") or "grafo indisponível")
                + ". O laudo não inclui lastro, mitigação, detecção nem faixas OSV/NVD "
                  "do grafo.\n")
    if mode != "dev":
        return ("\n## Base de conhecimento\n\n**Base de conhecimento:** grafo consultado — "
                f"{s['nos']:,} nós e {s['arestas']:,} arestas. O **profanus-kb** foi usado para "
                "checar a faixa de versão, a maturidade da exploração e as referências de correção; "
                "os detalhes técnicos aparecem dentro de cada achado. Sem o grafo, o laudo declara "
                "análise degradada.\n")
    return ("\n## Base de conhecimento\n\n**Base de conhecimento:** grafo consultado — "
            f"{s['nos']:,} nós e {s['arestas']:,} arestas "
            f"({s.get('nos_conhecimento') or s['nos']:,} nós de conhecimento, "
            f"{s.get('trechos') or 0:,} trechos citados).\n\n"
            "Cada achado é cruzado com o grafo **profanus-kb** ("
            f"{s.get('nos_conhecimento') or s['nos']:,} nós de conhecimento, {s['arestas']:,} arestas, "
            f"{s.get('trechos') or 0:,} trechos citados): cada afirmação sobre uma classe leva ao "
            "trecho que a atesta e à fonte original (MITRE, NVD, HackerOne, fórum), e não a uma "
            "lista de siglas. Cada achado traz ainda mitigação do CWE, regras Sigma e estratégia "
            "de detecção com o canal de log, controle NIST 800-53 e contramedida D3FEND. "
            "O lastro **não é igual entre classes**: cada achado declara quantos CVE(s) a "
            "classe tem classificados, quantos foram explorados no mundo real (KEV) e quantos "
            "relatos a demonstram — uma classe \"forte\" e uma \"fraca\" não valem o mesmo. "
            "A **ordem dos achados usa este lastro**: a severidade manda, mas uma classe com "
            "exploração comprovada no mundo real (KEV) sobe — vale mais que um degrau de "
            "severidade e menos que dois. O lastro de cada achado está declarado acima. "
            "As pontes inferidas (GTFOBins, D3FEND, CWE→T1190) estão marcadas como tal no grafo; "
            "sem o grafo no disco o laudo declara análise degradada.\n")


def _metrics_dict(ctx: Context, findings: list[Finding]) -> dict[str, Any]:
    """As métricas do run, e as que não foram medidas (n/d ≠ 0).

    O relatório não pode dizer "precisão 100%" quando nunca houve revisão humana: o que não
    se mediu fica `n/d`, e é o cliente quem lê a diferença.
    """
    counts = _counts(findings)
    proofs = dict(ctx.state.get("proof_counts") or {})
    rows = list(ctx.state.get("coverage_rows") or [])
    applicable = sum(1 for r in rows if r.applicable or r.tested)
    tested = sum(1 for r in rows if r.tested)
    replayed = [f for f in findings if getattr(f, "verdict", None) is not None]
    ok = sum(1 for f in replayed if f.verdict is not None and f.verdict.ok)
    return {
        "achados": len(findings),
        "por_severidade": {s: counts[s] for s in SEVERITIES},
        "instancias": sum(len(f.instances or []) for f in findings),
        "provas": {"witness": proofs.get("witness", 0), "template": proofs.get("template", 0),
                   "version": proofs.get("version", 0)},
        "testemunhos_reexecutados": {"ok": ok, "total": len(replayed)},
        "classes_testadas": tested,
        "classes_aplicaveis": applicable,
        "cobertura_das_classes": (round(tested / applicable, 3) if applicable else None),
        # A mesma definicao do portao `reproduces`: qualquer dos tres nomes serve. Contar so
        # `path` dava 1 de 7 num run real onde todos os achados tinham ficheiro (medido em
        # public-firing-range, 29/11) — a metrica estava a mentir sobre o motor.
        "achados_com_evidencia": sum(
            1 for f in findings
            if any((f.evidence or {}).get(k) for k in ("path", "response_path", "evidence_path"))),
        "pedidos_por_achado": None,
        "precisao_validada_a_mao": None,
        "falsos_negativos_por_instabilidade": None,
        "nota": "n/d = não medido neste run (não é zero)",
    }


def _metrics(ctx: Context, findings: list[Finding]) -> str:
    m = _metrics_dict(ctx, findings)
    sev = "/".join(str(m["por_severidade"][s]) for s in SEVERITIES)
    re = m["testemunhos_reexecutados"]
    cob = m["cobertura_das_classes"]
    rows = [
        "| métrica | valor |",
        "|---|---:|",
        "| Achados (críticos/altos/médios/baixos/info) | " + str(m["achados"]) + " (" + sev + ") |",
        "| Instâncias agrupadas | " + str(m["instancias"]) + " |",
        "| Achados com testemunho reexecutado | " + str(m["provas"]["witness"]) + " |",
        "| Testemunhos que reexecutaram OK | " + str(re["ok"]) + "/" + str(re["total"]) + " |",
        "| Classes testadas / aplicáveis | " + str(m["classes_testadas"]) + "/"
        + str(m["classes_aplicaveis"]) + (" (" + str(int(cob * 100)) + "%)" if cob is not None else "") + " |",
        "| Achados com evidência em ficheiro | " + str(m["achados_com_evidencia"]) + " |",
        "| Pedidos por achado confirmado | n/d |",
        "| Precisão validada à mão | n/d |",
        "| Falsos negativos por instabilidade | n/d |",
    ]
    return "\n".join(rows) + "\n\n*" + m["nota"] + "*\n"


def run(ctx: Context) -> StageResult:
    t0 = time.time()
    res = StageResult(stage="e5")
    findings: list[Finding] = _sorted(list(ctx.state.get("e5_findings") or []))
    live.step("report", f"gerando laudo ({len(findings)} achados)")
    os.makedirs(ctx.workdir, exist_ok=True)

    modo = _report_mode()
    res.coverage.append(Coverage(stage="e5", tool="report", tested=len(findings), skipped=0,
                                 note="report.md, report.json, report.sarif"))
    kb_status = _kb_status()
    if modo == "dev":
        md = [
            _front_matter(ctx, findings),
            "# Relatório de verificação — " + ctx.asset.value, "",
            "## Cabeçalho do run", "",
            _header(ctx), "",
            "## Sumário", "",
            _severity_table(findings), "",
            _summary(ctx, findings), "",
            "## Métricas", "",
            _metrics(ctx, findings), "",
            "## Achados", "",
        ]
        md += ([_finding_md(ctx, f) for f in findings]
               or ["Nenhum achado confirmado neste run.", ""])
        md += ["", "## Cobertura", "", _coverage_matrix(ctx), "",
               _coverage_table(ctx, e5_result=res), "", METHOD, _kb_note(kb_status, "dev")]
    else:
        md = [
            _front_matter(ctx, findings),
            "# Relatório de verificação — " + ctx.asset.value, "",
            "## Cabeçalho do run", "",
            _header(ctx), "",
            "## Sumário", "",
            _severity_table(findings), "",
            _summary_cliente(ctx, findings), "",
            "## Métricas", "",
            "<details>",
            "<summary>Métricas do teste</summary>", "",
            _metrics(ctx, findings), "",
            "</details>", "",
            "## Achados", "",
        ]
        md += ([_finding_md_cliente(ctx, f) for f in findings]
               or ["Nenhum achado confirmado neste run.", ""])
        md += [
            "", "## Cobertura", "",
            "<details>",
            "<summary>Cobertura detalhada e limitações</summary>", "",
            _coverage_matrix(ctx), "", _coverage_table(ctx, e5_result=res), "",
            METHOD, "",
            "</details>", "",
            _kb_note(kb_status, "cliente"),
        ]
    text = "\n".join(md)

    ctx.state["metrics"] = _metrics_dict(ctx, findings)
    md_path = os.path.join(ctx.workdir, "report.md")
    with open(md_path, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(text)

    def _finding_com_guia(f: Finding) -> dict[str, Any]:
        data = _finding_json(f)
        data["guia"] = _guia(f)
        return data

    json_path = os.path.join(ctx.workdir, "report.json")
    with open(json_path, "w", encoding="utf-8", newline="\n") as fh:
        json.dump(
            {
                "report": REPORT_VERSION,
                "contrato": str(ctx.state.get("contract_version", "1")),
                "run": ctx.run_id,
                "asset": ctx.asset.value,
                "modo": modo,
                "base_conhecimento": kb_status,
                "findings": [_finding_com_guia(f) for f in findings],
            },
            fh, ensure_ascii=False, indent=1, default=str,
        )

    rules, results = [], []
    for f in findings:
        rule_id = (f.cwe[0] if f.cwe else (f.cve[0] if f.cve else "profanus.generic"))
        if rule_id not in [r["id"] for r in rules]:
            rules.append({"id": rule_id, "name": (f.cwe[0] if f.cwe else "ProfanusFinding").replace("-", ""),
                          "shortDescription": {"text": redact_text(f.title)},
                          "properties": {"cwe": f.cwe, "cve": f.cve, "security-severity": str(f.cvss)}})
        loc = [{"physicalLocation": {"artifactLocation": {
            "uri": redact_url(f.endpoint) or ctx.asset.value}}}]
        props = {"confidence": f.confidence, "id": f.id, "repro": _repro(f)}
        if modo == "cliente":
            props["guia"] = _guia(f)
        results.append({"ruleId": rule_id, "level": LEVEL.get(f.severity, "note"),
                        "message": {"text": redact_text(f.title) + " (" + f.severity
                                    + ", CVSS " + str(f.cvss) + ")"},
                        "locations": loc,
                        "properties": props})
    sarif = {"$schema": "https://json.schemastore.org/sarif-2.1.0.json", "version": "2.1.0",
             "runs": [{"tool": {"driver": {"name": "Profanus", "version": "0.1.0",
                                                "informationUri": "https://profanus.dev", "rules": rules}},
                       "results": results,
                       "properties": {"modo": modo}}]}
    with open(os.path.join(ctx.workdir, "report.sarif"), "w", encoding="utf-8", newline="\n") as fh:
        json.dump(sarif, fh, ensure_ascii=False, indent=1)

    for path in (md_path, json_path, os.path.join(ctx.workdir, "report.sarif")):
        res.evidence.append(prove_file(path, stage="e5"))

    res.seconds = round(time.time() - t0, 3)
    return res
