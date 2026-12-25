"""Profanus engine — contract. Everything that crosses a stage boundary lives here.

Regra: uma etapa (stage) recebe um Context e devolve um StageResult. Nada mais.
Nenhum stage importa outro stage. Toda a evidência é um ficheiro dentro do run.
"""
from __future__ import annotations

import hashlib
import json
import re
import time
from dataclasses import dataclass, field, asdict
from typing import Any, Literal

CONTRACT_VERSION = "1"

# O que nunca pode sair num relatorio/comando de reproducao: credenciais de sessao.
REDACTED = "***"
SENSITIVE_HEADERS = frozenset({
    "authorization", "proxy-authorization", "authentication", "cookie", "set-cookie",
    "x-api-key", "api-key", "x-auth-token", "x-access-token", "x-session-token",
    "x-csrf-token", "x-xsrf-token", "x-amz-security-token", "x-profanus-session-ref",
})

# Nomes de campos que carregam segredo em query string, form ou JSON. O prefixo/sufixo
# separado por `_`/`-` cobre access_token, password_confirmation, X-Api-Key, etc.
_SECRET_KEY = (r"(?:[a-z0-9._]+[_-])*"
               r"(?:password|passwd|pwd|pass|senha|passphrase|token|secret|totp[_-]?secret"
               r"|client[_-]?secret|mfa[_-]?secret|otp[_-]?secret|private[_-]?key|api[_-]?key"
               r"|authorization|cookie|bearer|session(?:id)?|phpsessid|jsessionid"
               r"|accesstoken|refreshtoken|sessiontoken|idtoken|authtoken|csrftoken|sid)"
               r"(?:[_-][a-z0-9]+)*")
_SECRET_FORM_RE = re.compile(r"(?i)(^|[^a-z0-9_.-])(?!(?:set-cookie)\s*=)(" + _SECRET_KEY + r")=([^&\s\"'#]*)")
# Authorization/Cookie em texto podem ter espacos (`Bearer xxx`, `a=b; c=d`): o valor vai
# ate ao fim do campo, nao so ate ao primeiro espaco.
_SECRET_WIDE_RE = re.compile(
    r"(?i)(^|[^a-z0-9_.-])(authorization|proxy-authorization|cookie)=([^&\r\n\"'#]*)")
_SECRET_JSON_RE = re.compile(r"(?i)(\"(?!(?:set-cookie)\")(" + _SECRET_KEY + r")\"\s*:\s*\")((?:\\.|[^\"\\])*)(\")")
_SET_COOKIE_JSON_RE = re.compile(r'(?i)("set-cookie"\s*:\s*")((?:\\.|[^"\\])*)(")')
_USERINFO_RE = re.compile(r"(?i)\b([a-z][a-z0-9+.-]*://)([^/\s:@]+):([^/\s@]+)@")
# Fragmento de login do browser (`#u=...&p=<senha>&t=...`): tolera espacos/aspas antes/dentro.
_FRAGMENT_PASS_RE = re.compile(r"(?i)(#(?:[^&#\r\n]+=[^&#\r\n]*&)*p=)([^&#\r\n]*)")
_FORM_P_RE = re.compile(r"(?i)(^|&)(p)=([^&\r\n]*)")
_HEADER_LINE_RE = re.compile(
    r"(?im)^([ \t]*(?:authorization|proxy-authorization|authentication|cookie|set-cookie"
    r"|x-api-key|api-key|x-auth-token|x-access-token|x-session-token)[ \t]*:[ \t]*)(.+)$")
_SET_COOKIE_TEXT_RE = re.compile(r"(?i)(\bset-cookie\s*[:=]\s*)([^\r\n]+)")


def is_sensitive_header(name: Any) -> bool:
    """Cookie/Authorization/Set-Cookie e variantes de token/secret/api-key."""
    n = str(name or "").strip().lower()
    if not n:
        return False
    if n in SENSITIVE_HEADERS:
        return True
    return any(mark in n for mark in ("token", "secret", "cookie", "authorization",
                                      "api-key", "apikey"))


SENSITIVE_KEYS = frozenset({
    "authorization", "proxy-authorization", "authentication", "cookie", "cookies",
    "token", "auth_token", "id_token", "csrf_token", "xsrf_token", "bearer",
    "secret", "totp_secret", "totp-secret", "totpsecret",
    "client_secret", "client-secret", "mfa_secret", "otp_secret",
    "private_key", "private-key", "passphrase",
    "api_key", "apikey", "api-key", "password", "passwd", "pwd",
    "pass", "senha", "access_token", "refresh_token", "session", "sessionid",
    "session_id", "x-api-key", "x-auth-token", "x-access-token", "x-session-token",
    "x-csrf-token", "x-xsrf-token",
})


def is_sensitive_key(name: Any) -> bool:
    """Chave de estrutura (JSON/evidencia) cujo valor nao pode ir para o relatorio."""
    return str(name or "").strip().lower() in SENSITIVE_KEYS


_COOKIE_SPLIT_RE = re.compile(r",(?=\s*[^;,=\s]+=)")
_COOKIE_ATTRS = frozenset({
    "expires", "path", "domain", "max-age", "samesite", "secure", "httponly",
    "priority", "partitioned",
})


def _redact_set_cookie_one(line: str) -> str:
    parts = [p.strip() for p in line.split(";")]
    first = parts[0]
    if "=" in first:
        name = first.split("=", 1)[0].strip()
        parts[0] = (name + "=" + REDACTED) if name else REDACTED
    else:
        parts[0] = REDACTED
    for i in range(1, len(parts)):
        if "=" not in parts[i]:
            continue
        attr = parts[i].split("=", 1)[0].strip().lower()
        if attr not in _COOKIE_ATTRS:
            # Set-Cookie combinado (`a=1, b=2`) ou atributo desconhecido com valor:
            # nao ha como saber se e segredo, entao o valor sai.
            name = parts[i].split("=", 1)[0].strip()
            parts[i] = (name + "=" + REDACTED) if name else REDACTED
    return "; ".join(parts)


def redact_set_cookie(value: Any) -> str:
    """Set-Cookie sem o valor: `sid=***; Path=/; HttpOnly` (nomes e flags ficam)."""
    if isinstance(value, (list, tuple)):
        return "\n".join(redact_set_cookie(v) for v in value)
    lines = str(value if value is not None else "").splitlines() or [""]
    out: list[str] = []
    for line in lines:
        out.extend(_redact_set_cookie_one(one) for one in _COOKIE_SPLIT_RE.split(line))
    return "\n".join(out)


def looks_like_set_cookie(value: Any) -> bool:
    """`sid=...; Path=/; HttpOnly` — um Set-Cookie cru, mesmo fora de um header."""
    text = str(value if value is not None else "")
    if ";" not in text or "=" not in text:
        return False
    return bool(re.match(r"(?is)^\s*[^=;\s]+=[^;]*;\s*(?:[^;]*;\s*)*"
                         r"(?:path|expires|max-age|domain|secure|httponly|samesite)\b", text))


def _redact_header_line(match: "re.Match[str]") -> str:
    name = match.group(1).split(":", 1)[0].strip().lower()
    if name == "set-cookie":
        return match.group(1) + redact_set_cookie(match.group(2))
    return match.group(1) + REDACTED


def redact_text(text: Any) -> str:
    """Tira segredos de texto livre: `k=v`, JSON, userinfo de URL e linhas de header."""
    out = str(text if text is not None else "")
    if not out:
        return out
    out = _USERINFO_RE.sub(lambda m: m.group(1) + m.group(2) + ":" + REDACTED + "@", out)
    out = _FRAGMENT_PASS_RE.sub(lambda m: m.group(1) + REDACTED, out)
    out = _SET_COOKIE_JSON_RE.sub(
        lambda m: m.group(1) + redact_set_cookie(m.group(2)) + m.group(3), out)
    out = _SECRET_JSON_RE.sub(lambda m: m.group(1) + REDACTED + m.group(4), out)
    out = _SECRET_WIDE_RE.sub(lambda m: m.group(1) + m.group(2) + "=" + REDACTED, out)
    out = _SECRET_FORM_RE.sub(lambda m: m.group(1) + m.group(2) + "=" + REDACTED, out)
    out = _HEADER_LINE_RE.sub(_redact_header_line, out)
    return _SET_COOKIE_TEXT_RE.sub(
        lambda m: m.group(1) + redact_set_cookie(m.group(2)), out)


def redact_url(url: Any) -> str:
    """URL sem credenciais: userinfo (`user:***@`) e parametros sensiveis."""
    return redact_text(url)


def redact_headers(headers: Any) -> Any:
    """Copia dos headers com os sensiveis redigidos (Set-Cookie mantem nome/flags)."""
    if isinstance(headers, (list, tuple)):
        return [redact_text(item) if isinstance(item, str) else item for item in headers]
    if not isinstance(headers, dict):
        return redact_text(headers)
    out: dict[Any, Any] = {}
    for name, value in headers.items():
        low = str(name).strip().lower()
        # Referencia interna do vault de sessao: nao e parte do pedido que o cliente
        # precisa de ver, e o valor real nunca esta aqui.
        if low == "x-profanus-session-ref":
            continue
        if is_sensitive_header(name):
            out[name] = (redact_set_cookie(value)
                         if low == "set-cookie" else REDACTED)
        elif isinstance(value, str):
            out[name] = redact_text(value)
        else:
            out[name] = value
    return out


def redact_request(request: Any) -> Any:
    """Pedido (method/url/headers/body) pronto para serializar."""
    if not isinstance(request, dict):
        return redact_text(request)
    out: dict[Any, Any] = {}
    for key, value in request.items():
        low = str(key).lower()
        if low == "headers":
            out[key] = redact_headers(value)
        elif low in ("url", "uri"):
            out[key] = redact_url(value) if isinstance(value, str) else redact_data(value)
        elif low == "body":
            out[key] = redact_text(value) if isinstance(value, str) else redact_data(value)
        else:
            out[key] = redact_data(value)
    return out


def redact_data(value: Any) -> Any:
    """Copia recursiva para report.json/SARIF/Markdown: headers, URLs e segredos `k=v`."""
    if isinstance(value, dict):
        out: dict[Any, Any] = {}
        for key, child in value.items():
            low = str(key).lower()
            if low == "headers":
                out[key] = redact_headers(child)
            elif low == "set-cookie":
                out[key] = redact_set_cookie(child)
            elif low == "payload" and isinstance(child, str) and looks_like_set_cookie(child):
                out[key] = redact_set_cookie(child)
            elif low in ("request", "control", "compare"):
                out[key] = redact_request(child)
            elif low in ("url", "uri", "endpoint", "baseline_url", "marker_url"):
                out[key] = redact_url(child) if isinstance(child, str) else redact_data(child)
            elif is_sensitive_key(low):
                if isinstance(child, str):
                    out[key] = redact_set_cookie(child) if low == "cookie" else REDACTED
                elif isinstance(child, dict) and low in ("cookie", "cookies"):
                    out[key] = {ck: REDACTED for ck in child}
                elif isinstance(child, (list, tuple)):
                    out[key] = [redact_set_cookie(v) if isinstance(v, str) else redact_data(v)
                                for v in child]
                else:
                    out[key] = redact_data(child)
            else:
                out[key] = redact_data(child)
        return out
    if isinstance(value, (list, tuple)):
        return [redact_data(item) for item in value]
    if isinstance(value, str):
        return redact_text(value)
    return value

Confidence = Literal["proved", "version", "info"]
Severity = Literal["critical", "high", "medium", "low", "info"]


def _now() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


def h(*parts: str) -> str:
    return hashlib.sha256("|".join(parts).encode()).hexdigest()[:16]


@dataclass
class Asset:
    kind: Literal["domain", "ip", "repo", "image"]
    value: str
    asset_id: str = ""


@dataclass
class Host:
    host: str
    ip: str = ""
    ports: list[int] = field(default_factory=list)
    status: int = 0
    tech: list[str] = field(default_factory=list)
    tls: dict[str, Any] = field(default_factory=dict)
    cdn: str = ""
    title: str = ""


@dataclass
class Endpoint:
    url: str
    method: str = "GET"
    params: list[str] = field(default_factory=list)
    source: str = ""
    auth: bool = False


@dataclass
class Component:
    name: str
    version: str = ""
    ecosystem: str = ""          # npm | pypi | deb | go | generic
    via: str = ""                # sbom | header | html | banner | js
    cpe: str = ""
    product_key: str = ""        # chave usada em secrag cpe.sqlite (ex. http_server)


@dataclass
class Observation:
    """Sinal cru de uma ferramenta. Ainda não é achado."""
    stage: str
    tool: str
    target: str
    kind: str                    # host | endpoint | component | signal | error | coverage
    data: dict[str, Any] = field(default_factory=dict)


@dataclass
class Candidate:
    """Achado proposto. Só vira Finding se passar nos portões."""
    stage: str
    title: str
    cwe: list[str] = field(default_factory=list)     # CWE-79
    cve: list[str] = field(default_factory=list)
    endpoint: str = ""
    payload: str = ""
    confidence: Confidence = "info"
    severity: Severity = "info"
    cvss: float = 0.0
    reachability: str = ""       # proved | exposed | dependency-only
    oast_token: str = ""
    evidence: dict[str, Any] = field(default_factory=dict)
    gate_log: dict[str, Any] = field(default_factory=dict)
    dedup_key: str = ""
    # F0: a prova. `witness` é o pedido reexecutável; `proof` é o tipo de prova
    # (witness | template | version) e `verdict` o resultado do replay no E4.
    witness: Witness | None = None
    proof: str = ""                  # witness | template | version (vazio = nao declarada)
    verdict: Verdict | None = None

    def key(self) -> str:
        return self.dedup_key or h(self.endpoint, self.payload, ",".join(sorted(self.cwe)),
                                    ",".join(sorted(self.cve)), self.title)


@dataclass
class Finding(Candidate):
    id: str = ""                 # F-01
    fixed_version: str = ""
    remediation: str = ""
    references: list[str] = field(default_factory=list)
    instances: list[str] = field(default_factory=list)


@dataclass
class Coverage:
    """O que foi e o que não foi testado. É a honestidade do relatório."""
    stage: str
    tool: str = ""
    tested: int = 0
    skipped: int = 0
    note: str = ""


@dataclass
class Witness:
    """A prova reexecutável de um achado.

    `request` é o pedido exacto (método, URL, headers, corpo) que produz o efeito.
    `expect` diz o que tem de ser verdade na resposta. `control` é um pedido irmão que
    tem de NÃO satisfazer o seu próprio `expect` (o catch-all ou o valor benigno):
    sem controlo negativo, uma comparação entre duas respostas não prova nada.

    O mesmo objecto serve de portão (o E4 reexecuta-o), de bloco 'Reproduzir' do
    relatório (o curl é o mesmo pedido) e de teste de regressão.
    """
    kind: str                       # http | oast | browser | timing | state
    verifier: str                    # header_absent | cors_reflect | location_host | marker_echo | status | body_contains | catchall
    request: dict[str, Any] = field(default_factory=dict)
    expect: dict[str, Any] = field(default_factory=dict)
    control: dict[str, Any] | None = None   # {"request": {...}, "expect": {...}}
    compare: dict[str, Any] | None = None   # pedido irmao cuja resposta tem de DIFERIR (comparacao)
    samples: int = 2
    note: str = ""

    def curl(self) -> str:
        return curl_of(self.request)


@dataclass
class Verdict:
    """Resultado de reexecutar um Witness: o testemunho passa e o controlo falha."""
    ok: bool
    verifier: str = ""
    reason: str = ""
    runs: list[dict[str, Any]] = field(default_factory=list)
    control_runs: list[dict[str, Any]] = field(default_factory=list)
    samples: int = 0
    at: str = ""


@dataclass
class AttackUnit:
    """Uma unidade do plano: atacar (endpoint, param) com uma classe. Com orçamento."""
    endpoint: str
    cls: str                          # headers | cors | cookies | reflect | redirect | xss | ...
    param: str = ""
    flavor: str = ""                  # sqli_error | sqli_bool | sqli_time | xss | ...
    location: str = "query"           # query | header | body | path
    score: float = 0.0
    source: str = ""
    budget: int = 6                   # pedidos máximos que esta unidade pode gastar

    def key(self) -> str:
        return "|".join((self.cls, self.flavor, self.endpoint, self.param, self.location))


@dataclass
class CoverageRow:
    """O que o relatório diz por classe: aplicável, testado, com achado, ou não testado."""
    cls: str
    applicable: int = 0
    tested: int = 0
    failed: int = 0
    na: str = ""                      # razão de não aplicável / não testado
    note: str = ""

    def state(self) -> str:
        if self.na:
            return "N/A: " + self.na
        if self.tested == 0:
            return "Não testado"
        return "Testado"


def curl_of(request: dict[str, Any]) -> str:
    """O comando exacto que reproduz o pedido (o relatório mostra-o tal e qual).

    Seguranca: o metodo e citado (um metodo vindo de fora nao injecta shell), a URL e
    redigida (userinfo/parametros sensiveis) e headers sensiveis (Cookie, Authorization,
    Set-Cookie, tokens) nunca saem com o valor.
    """
    import shlex
    method = str(request.get("method") or "GET").upper()
    url = redact_url(str(request.get("url") or ""))
    parts = ["curl -sS -D- -X " + shlex.quote(method) + " " + shlex.quote(url)]
    for name, value in (request.get("headers") or {}).items():
        safe_headers = redact_headers({name: value})
        if name not in safe_headers:
            continue                    # referencia interna do vault de sessao
        parts.append("-H " + shlex.quote(str(name) + ": " + str(safe_headers[name])))
    body = request.get("body")
    if body not in (None, ""):
        body_red = _FORM_P_RE.sub(lambda m: m.group(1) + m.group(2) + "=" + REDACTED,
                                  redact_text(str(body)))
        parts.append("--data-raw " + shlex.quote(body_red))
    return " ".join(parts) + " | head -40"


@dataclass
class Limits:
    rps: float = 5.0
    timeout: int = 20
    hosts_max: int = 50
    run_minutes: int = 15
    window: str = ""
    profile: str = "standard"         # quick | standard | deep
    units_max: int = 0                # 0 = derivar do perfil


@dataclass
class Context:
    run_id: str
    asset: Asset
    workdir: str
    limits: Limits = field(default_factory=Limits)
    creds: dict[str, str] = field(default_factory=dict)
    dry_run: bool = False
    remote: str = "tisme"
    state: dict[str, Any] = field(default_factory=dict)

    def evidence_path(self, name: str) -> str:
        import os
        d = os.path.realpath(os.path.join(self.workdir, "ev"))
        os.makedirs(d, exist_ok=True)
        safe = os.path.basename(str(name or "evidence").replace("\\", "/")) or "evidence"
        path = os.path.realpath(os.path.join(d, safe))
        if os.path.commonpath([d, path]) != d or path == d:
            raise ValueError("nome de evidencia fora de ev/: " + str(name)[:80])
        return path


@dataclass
class StageResult:
    stage: str
    observations: list[Observation] = field(default_factory=list)
    candidates: list[Candidate] = field(default_factory=list)
    coverage: list[Coverage] = field(default_factory=list)
    errors: list[str] = field(default_factory=list)
    seconds: float = 0.0
    evidence: list[dict[str, Any]] = field(default_factory=list)
    status: str = "ok"                # ok | degraded | failed — ver classify_stage


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha256_file(path: str) -> str:
    hh = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            hh.update(chunk)
    return hh.hexdigest()


def write_evidence(ctx: Context, name: str, content: str | bytes, stage: str = "") -> dict[str, Any]:
    """Guarda prova dentro do run e devolve a entrada com sha256 (contrato da evidência)."""
    import os
    data = content.encode("utf-8") if isinstance(content, str) else content
    if hasattr(ctx, "evidence_path"):
        path = ctx.evidence_path(name)
    else:
        d = os.path.join(ctx.workdir, "ev")
        os.makedirs(d, exist_ok=True)
        path = os.path.join(d, name)
    with open(path, "wb") as f:
        f.write(data)
    return {"stage": stage, "file": name, "path": path,
            "sha256": sha256_bytes(data), "bytes": len(data)}


def prove_file(path: str, stage: str = "", name: str = "") -> dict[str, Any]:
    """Regista um ficheiro já escrito (ex.: relatório fora de ev/) com o seu sha256."""
    import os
    return {"stage": stage, "file": name or os.path.basename(path), "path": path,
            "sha256": sha256_file(path), "bytes": os.path.getsize(path)}


def evidence_manifest(run_id: str, stages: dict[str, StageResult]) -> dict[str, Any]:
    files: list[dict[str, Any]] = []
    for stage in stages.values():
        files.extend(stage.evidence)
    return {"run_id": run_id, "contract_version": CONTRACT_VERSION,
            "files": sorted(files, key=lambda e: (e.get("stage", ""), e.get("file", ""))),
            "total": len(files)}


@dataclass
class Run:
    run_id: str
    asset: Asset
    started: str = field(default_factory=_now)
    finished: str = ""
    plan: str = ""
    tools: dict[str, str] = field(default_factory=dict)
    stages: dict[str, StageResult] = field(default_factory=dict)
    findings: list[Finding] = field(default_factory=list)
    suppressed: list[str] = field(default_factory=list)
    # F4: as métricas do run (o que se mediu, e o que ficou n/d) vão no run.json.
    metrics: dict[str, Any] = field(default_factory=dict)
    scope_sha256: str = ""            # sha256 do scope canonico (A1); vazio so em bench


STAGE_STATUS = ("ok", "degraded", "failed")

# Ferramenta em falta ou indisponivel: o erro diz-o por estas palavras (minusculas).
_TOOL_MISSING = ("missing", "not found", "nao instalad", "não instalad", "ausente", "indispon")


def classify_stage(res: "StageResult", raised: bool = False) -> str:
    """Estado de uma etapa, de forma conservadora (so `failed` fecha o run com exit 6).

    failed   — a etapa levantou excecao (`raised`), ou trouxe erros e NAO produziu nada
               (sem observacoes, candidatos, cobertura nem evidencia) e algum erro nao e
               de ferramenta em falta.
    degraded — ha erros e (a) todos sao de ferramenta em falta/indisponivel, ou (b) a etapa
               ainda produziu saida: resultado parcial, honesto sobre o que falta.
    ok       — sem erros.
    """
    if raised:
        return "failed"
    errors = [str(e).lower() for e in res.errors]
    if not errors:
        return "ok"
    if all(any(m in e for m in _TOOL_MISSING) for e in errors):
        return "degraded"
    produced = bool(res.observations or res.candidates or res.coverage or res.evidence)
    return "degraded" if produced else "failed"


def to_json(obj: Any) -> Any:
    if hasattr(obj, "__dataclass_fields__"):
        return asdict(obj)
    return obj


def dump(path: str, obj: Any) -> None:
    with open(path, "w", encoding="utf-8") as f:
        json.dump(to_json(obj), f, ensure_ascii=False, indent=1, sort_keys=True)
