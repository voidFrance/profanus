"""E5 — o relatório que o cliente recebe: .md (AI-ready), .json e .sarif.

O `.md` é um contrato com o cliente e com a app (download em
`GET /api/runs/<id>/report`): formato versionado `report: 1`, determinístico
(mesma entrada => bytes iguais) e com a prova de cada achado (caminho + SHA-256).
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import time
from typing import Any, Iterator

from ..contract import Context, Coverage, Finding, StageResult, prove_file, sha256_file, to_json
from ..kb import KB

REPORT_VERSION = 1
SEVERITIES = ("critical", "high", "medium", "low", "info")
RANK = {name: idx for idx, name in enumerate(SEVERITIES)}

LEVEL = {"critical": "error", "high": "error", "medium": "warning", "low": "note", "info": "note"}
REMEDIATION = {
    "CWE-20": "Validar entradas no servidor por allowlist estrita de tipo, formato, faixa e tamanho.",
    "CWE-22": "Normalizar e validar caminhos com allowlist de diretório base; bloquear '..' e symlinks fora da raiz.",
    "CWE-77": "Evitar montar comandos com entrada do usuário; usar APIs nativas ou allowlist estrita de argumentos.",
    "CWE-78": "Evitar shell=True; usar argumentos parametrizados e allowlist estrita de comandos/valores.",
    "CWE-79": "Codificar a saída no contexto (HTML/atributo/JS) e aplicar CSP sem 'unsafe-inline'.",
    "CWE-89": "Consultas parametrizadas; nunca concatenar entrada em SQL.",
    "CWE-93": "Remover/rejeitar CR e LF (\\r, \\n) em valores escritos em headers HTTP.",
    "CWE-94": "Nunca avaliar entrada do usuário como código (eval/exec/new Function); isolar e usar allowlist.",
    "CWE-98": "Nunca passar entrada do usuário para include/require; mapear chaves fixas para arquivos permitidos.",
    "CWE-121": "Usar funções com checagem de limite e compilação com proteções de stack (canary/ASLR/DEP).",
    "CWE-122": "Validar tamanhos de alocação/cópia no heap e preferir linguagens ou containers memory-safe.",
    "CWE-125": "Validar índices e limites antes de ler buffers ou arrays.",
    "CWE-200": "Remover Server/X-Powered-By ou reduzir à versão major e evitar vazamento de dados internos.",
    "CWE-204": "Uniformizar mensagens, status e tempo de resposta em login, cadastro e recuperação de senha.",
    "CWE-215": "Desativar rotas/flags de debug e stack traces em produção.",
    "CWE-269": "Aplicar princípio do menor privilégio e validar papel no servidor em cada operação.",
    "CWE-284": "Negar por omissão e impor controle de acesso no servidor em toda rota e recurso.",
    "CWE-285": "Validar autorização no servidor para cada ação, não apenas na interface.",
    "CWE-287": "Exigir autenticação forte no servidor, validar sessão/assinatura e rotacionar tokens.",
    "CWE-288": "Centralizar a autenticação e bloquear caminhos/endpoints alternativos que contornem o login.",
    "CWE-306": "Exigir autenticação no servidor em toda funcionalidade crítica antes de executar qualquer lógica.",
    "CWE-307": "Aplicar rate limit, backoff e bloqueio progressivo por conta e IP em autenticação.",
    "CWE-319": "HSTS: max-age >= 15552000; includeSubDomains e redirecionar HTTP para HTTPS.",
    "CWE-347": "Verificar assinatura criptográfica com algoritmo explícito (rejeitar alg=none e chaves ambíguas).",
    "CWE-352": "Exigir token anti-CSRF e cookies SameSite=Lax/Strict em ações que mudam estado.",
    "CWE-362": "Usar transações atômicas, locks ou chaves de idempotência em operações concorrentes.",
    "CWE-416": "Invalidar referências após liberação e adotar RAII/ownership/linguagens memory-safe.",
    "CWE-425": "Exigir autorização no backend em rotas internas/diretas; não confiar em obscuridade.",
    "CWE-434": "Validar tipo real (conteúdo/extensão por allowlist), renomear arquivo e servir fora do webroot.",
    "CWE-436": "Enviar X-Content-Type-Options: nosniff e Content-Type explícito.",
    "CWE-502": "Evitar desserialização insegura de dados não confiáveis; usar JSON/schemas estritos com allowlist.",
    "CWE-538": "Bloquear acesso público a /.env, /.git, backups e arquivos de configuração.",
    "CWE-548": "Desativar directory listing no servidor web/reverse proxy.",
    "CWE-601": "Validar redirecionamentos com allowlist de hosts/rotas relativas.",
    "CWE-614": "Cookie com Secure, HttpOnly e SameSite=Lax ou Strict.",
    "CWE-639": "Verificar no servidor se o usuário autenticado é dono do objeto/tenant antes de retornar ou alterar.",
    "CWE-640": "Usar tokens de reset aleatórios, de uso único, expiração curta e validar Host contra allowlist.",
    "CWE-693": "CSP explícita e headers de proteção ativos por omissão.",
    "CWE-787": "Checar limites antes de escrever em buffers e ativar sanitizers/proteções de memória.",
    "CWE-840": "Validar invariantes de negócio e estado da máquina no servidor em cada transição.",
    "CWE-841": "Impor ordem obrigatória de etapas no servidor (nunca confiar apenas no fluxo do cliente).",
    "CWE-862": "Impor checagem de autorização no servidor em cada endpoint/ação antes do acesso ao recurso.",
    "CWE-863": "Revalidar permissões e escopo do usuário no servidor em cada endpoint e método.",
    "CWE-915": "Usar allowlist explícita de campos aceitos (DTO/schema) em vez de bind direto de payload.",
    "CWE-918": "Validar URLs de saída com allowlist de hosts/esquemas e bloquear IPs privados/metadata.",
    "CWE-942": "CORS com origem explícita; '*' nunca com credenciais.",
    "CWE-1004": "Marcar cookies de sessão e autenticação com a flag HttpOnly.",
    "CWE-1021": "Enviar X-Frame-Options: DENY (ou CSP frame-ancestors 'none').",
    "CWE-1275": "Definir SameSite=Lax ou Strict nos cookies de sessão.",
    "CWE-1336": "Nunca renderizar entrada do usuário como template; usar placeholders/auto-escape.",
    "CWE-1478": "Validar e impor schema/tipo estrito antes de persistir dados no banco ou storage.",
}

_SHA256_RE = re.compile(r"^[0-9a-fA-F]{64}$")
_PATH_KEYS = ("path", "evidence_path", "response_path", "file")


def _repro(f: Finding) -> str:
    w = getattr(f, "witness", None)
    if w is not None:
        try:
            return w.curl()
        except Exception:                       # noqa: BLE001 — cai no curl simples
            pass
    url = f.endpoint or "<endpoint>"
    if f.payload:
        sep = "&" if "?" in url else "?"
        url = url + sep + f.payload.lstrip("?&")
    return "curl -sS -D- '" + url + "' | head -40"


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
        "ferramentas:",
    ]
    rendered = ["  " + str(k) + ": \"" + str(v) + "\"" for k, v in sorted(tools.items())]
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
        "Começar por **" + top.id + " — " + top.title + "** (" + top.severity + ", " + str(top.cvss) + "): "
        + (top.endpoint or "sem endpoint") + ". Correção: " + (top.remediation or REMEDIATION.get(
            top.cwe[0] if top.cwe else "", "ver referência do CWE.")) + "\n"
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


def _coverage_table(ctx: Context, e5_coverage: list[Coverage] | None = None) -> str:
    rows = ["| etapa | ferramenta | testado | saltado | nota |", "|---|---|---|---|---|"]
    for name in ("e0", "e1", "e2", "e3", "e3e", "e4", "e5"):
        if name == "e5" and e5_coverage is not None:
            coverage = list(e5_coverage)
        else:
            stage_result = ctx.state.get(name)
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
        base += " — " + v.reason
    if w.control:
        base += "; controlo negativo presente"
    return base


def _description(f: Finding) -> str:
    for key in ("description", "desc"):
        value = f.evidence.get(key)
        if value:
            return str(value)
    return ("Achado confirmado no estágio " + (f.stage or "?")
            + "; o título e a evidência abaixo descrevem o comportamento observado.")


def _impact(f: Finding) -> str:
    return ("confirmado no alvo" if f.reachability == "proved" else
            "componente exposto no caminho de execução" if f.reachability == "exposed" else
            "dependência, sem prova de execução")


def _remediation(f: Finding) -> str:
    from .. import cwe_catalog
    cwe = f.cwe[0] if f.cwe else ""
    kb = KB.get()
    text = (
        f.remediation
        or REMEDIATION.get(cwe, "")
        or (kb.fix(cwe) if kb and cwe else "")
        or (cwe_catalog.fix(cwe) if cwe else "")
        or "Ver a referência do CWE"
    )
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


def _finding_md(ctx: Context, f: Finding) -> str:
    kb_lines = _kb_lines(f)
    out = [
        "### " + f.id + " — " + f.title, "",
        "- **Severidade:** " + f.severity + " (CVSS " + str(f.cvss) + ")",
        "- **Confiança:** " + f.confidence,
        "- **Prova:** " + _proof_line(f),
        "- **CWE:** " + (", ".join(f.cwe) or "-"),
        "- **CVE:** " + (", ".join(f.cve) or "-"),
        "- **Endpoint:** " + (f.endpoint or "-"),
    ]
    if f.instances and len(f.instances) > 1:
        out.append("- **Instâncias:** " + str(len(f.instances)) + " (" + ", ".join(f.instances[:5]) + ")")
    if f.fixed_version:
        out.append("- **Versão corrigida:** " + f.fixed_version)
    out += [
        "",
        "**Descrição:** " + _description(f), "",
        "**Impacto:** " + _impact(f), "",
        "**Correção:** " + _remediation(f), "",
        *kb_lines, *([""] if kb_lines else []),
        "**Evidência:**", "",
        "```http",
        str(f.evidence.get("request", "(ver ficheiro de evidência)"))[:1200],
        "```", "",
        _evidence_table(ctx, f), "",
        "**Reproduzir:**", "",
        "```bash", _repro(f), "```", "",
    ]
    if f.references:
        out.append("**Referências:** " + ", ".join(f.references))
        out.append("")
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


def _kb_note() -> str:
    """A secção que diz com que base o relatório foi cruzado (e com que números)."""
    kb = KB.get()
    if kb is None:
        return ""
    s = kb.summary()
    return ("\n## Base de conhecimento\n\nCada achado é cruzado com o grafo **profanus-kb** ("
            f"{s.get('conhecimento') or s['nodes']:,} nós de conhecimento, {s['edges']:,} arestas, "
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
            "sem o grafo no disco o relatório sai exatamente como antes.\n")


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


def _cwe_summary(findings: list[Finding]) -> str:
    """Agrupa achados confirmados por CWE para priorizar correções de segurança."""
    if not findings:
        return ""
    grouped: dict[str, list[Finding]] = {}
    for f in findings:
        cwe = f.cwe[0] if f.cwe else "sem-CWE"
        grouped.setdefault(cwe, []).append(f)
    ordered = sorted(
        grouped.items(),
        key=lambda kv: (min(RANK.get(x.severity, 9) for x in kv[1]), -len(kv[1]), kv[0]),
    )
    rows = [
        "| CWE | qtd | maior severidade | correção prioritária |",
        "|---|---:|---|---|",
    ]
    for cwe, items in ordered:
        top = _sorted(items)[0]
        fix = _remediation(top)
        rows.append(f"| {cwe} | {len(items)} | {top.severity} | {_one_line(fix)} |")
    return "\n".join(rows) + "\n"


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
    os.makedirs(ctx.workdir, exist_ok=True)

    e5_coverage = [Coverage(stage="e5", tool="report", tested=len(findings), skipped=0,
                            note="report.md, report.json, report.sarif")]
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
    ]
    cwe_table = _cwe_summary(findings)
    if cwe_table:
        md += ["## Plano de correção por CWE", "", cwe_table, ""]
    md += [
        "## Achados", "",
    ]
    md += ([_finding_md(ctx, f) for f in findings] or ["Nenhum achado confirmado neste run.", ""])
    md += ["", "## Cobertura", "", _coverage_matrix(ctx), "", _coverage_table(ctx, e5_coverage), "", METHOD, _kb_note()]
    text = "\n".join(md)

    ctx.state["metrics"] = _metrics_dict(ctx, findings)
    md_path = os.path.join(ctx.workdir, "report.md")
    with open(md_path, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(text)

    json_path = os.path.join(ctx.workdir, "report.json")
    with open(json_path, "w", encoding="utf-8", newline="\n") as fh:
        json.dump(
            {
                "report": REPORT_VERSION,
                "contrato": str(ctx.state.get("contract_version", "1")),
                "run": ctx.run_id,
                "asset": ctx.asset.value,
                "findings": [to_json(f) for f in findings],
            },
            fh, ensure_ascii=False, indent=1, default=str,
        )

    rules, results = [], []
    for f in findings:
        rule_id = (f.cwe[0] if f.cwe else (f.cve[0] if f.cve else "profanus.generic"))
        if rule_id not in [r["id"] for r in rules]:
            rules.append({"id": rule_id, "name": (f.cwe[0] if f.cwe else "ProfanusFinding").replace("-", ""),
                          "shortDescription": {"text": f.title},
                          "properties": {"cwe": f.cwe, "cve": f.cve, "security-severity": str(f.cvss)}})
        loc = [{"physicalLocation": {"artifactLocation": {"uri": f.endpoint or ctx.asset.value}}}]
        results.append({"ruleId": rule_id, "level": LEVEL.get(f.severity, "note"),
                        "message": {"text": f.title + " (" + f.severity + ", CVSS " + str(f.cvss) + ")"},
                        "locations": loc,
                        "properties": {"confidence": f.confidence, "id": f.id, "repro": _repro(f)}})
    sarif = {"$schema": "https://json.schemastore.org/sarif-2.1.0.json", "version": "2.1.0",
             "runs": [{"tool": {"driver": {"name": "Profanus", "version": "0.1.0",
                                                "informationUri": "https://profanus.dev", "rules": rules}},
                       "results": results}]}
    with open(os.path.join(ctx.workdir, "report.sarif"), "w", encoding="utf-8", newline="\n") as fh:
        json.dump(sarif, fh, ensure_ascii=False, indent=1)

    for path in (md_path, json_path, os.path.join(ctx.workdir, "report.sarif")):
        res.evidence.append(prove_file(path, stage="e5"))

    res.coverage.append(e5_coverage[0])
    res.seconds = round(time.time() - t0, 3)
    return res
