"""F2 — acesso: as contas, as sessoes e a superficie que cada classe precisa.

O F1 prova injectcao com quatro pecas: o pedido, a agulha, o pedido irmao e o controlo.
O F2 tem uma dificuldade propria: o que prova um IDOR nao e uma diferenca de bytes, e que
a resposta a conta B traz o dado da conta A — e que a MESMA URL pedida pela propria A
(o controlo) traz outra coisa. Por isso cada conta tem de ter um MARCADOR: um texto que
so aparece na pagina dela (o email, o nome, o id). Sem marcador nao ha prova, e sem duas
contas nao ha F2.

O intake e um JSON (`--accounts`):

    {
      "base": "http://127.0.0.1:8765",
      "accounts": [
        {"name": "alice", "role": "user", "id": "1",
         "login": {"method": "POST", "url": "{base}/login",
                   "body": "username=alice&password=alice-pw"},
         "capture": "cookie",
         "marker": {"url": "{base}/api/me", "regex": "alice@[^\\s\"]+"}},
        {"name": "admin", "role": "admin", "login": {...}}
      ],
      "admin_marker": "All users (2)",
      "surface": {
        "idor": ["{base}/api/users/{id}"],
        "admin": ["{base}/admin/users"],
        "graphql": ["{base}/graphql"],
        "reset": ["{base}/forgot"],
        "login": ["{base}/login"],
        "post": [{"url": "{base}/api/me", "body": "nickname=x", "fields": {"role": "admin"}}]
      }
    }

`{base}` e `{id}` (o id da conta) resolvem-se aqui; o resto e literal. O ficheiro nao
leva segredos a mais do que o teste exige — mas o corpo do login leva a password, por isso
a evidencia guarda-o com os valores redigidos.
"""
from __future__ import annotations

import hashlib
import inspect
import json
import re
from dataclasses import dataclass, field
from typing import Any

from . import witness
from .contract import REDACTED, is_sensitive_header, redact_data, redact_text

ADMINISH = re.compile(r"(?i)^(admin|administrator|root|superuser|staff|owner|manager)$")
TOKENS = re.compile(r"(?i)^(csrf|xsrf|_token|token|authenticity_token|__requestverificationtoken)$")
PW = re.compile(r"(?i)(password|passwd|pwd|pass|senha|token|secret|api[_-]?key|authorization|cookie)"
                r"=([^&\s]+)")
# o mesmo segredo em JSON ({"password":"..."}) — o Juice Shop e muitos outros levam corpo JSON
PW_JSON = re.compile(r"(?i)(\"(?:password|passwd|pwd|pass|senha|token|secret|api[_-]?key|"
                     r"authorization|cookie)\"\s*:\s*\")([^\"]*)(\")")


def rank_of(role: str) -> int:
    """O papel vale pelo que e, nao pela ordem em que aparece no ficheiro."""
    r = (role or "").strip().lower()
    if ADMINISH.match(r) or "admin" in r or "super" in r:
        return 2
    if r in ("staff", "manager", "editor", "support"):
        return 1
    return 0


def subst(value: str, base: str = "", ident: str = "") -> str:
    """`{base}` e `{id}` — os dois unicos valores que o spec nao escreve a mao."""
    out = (value or "").replace("{base}", base.rstrip("/"))
    if "{id}" in out:
        out = out.replace("{id}", ident or "{id}")
    return out


def redact(text: str) -> str:
    """Tira segredos da evidencia: password/passwd/pwd/pass/senha/token/secret/api_key/
    authorization/cookie, em query string, JSON, URL com userinfo ou linha de header."""
    return redact_text(text)


def _redact_optional(value: Any) -> Any:
    return None if value is None else redact(str(value))


def _seal_label(label: str) -> str:
    return re.sub(r"[^A-Za-z0-9_.-]+", "_", label or "session")[:40] or "session"


SESSION_REF_HEADER = "X-Profanus-Session-Ref"


def seal_headers(headers: dict[str, Any] | None, vault: dict[str, Any],
                 label: str = "session") -> dict[str, Any]:
    """Headers para testemunho/evidencia: sensiveis viram `***`, valor vai ao vault.

    Um header de referencia (sem segredo) diz ao transporte do run qual era o conjunto
    de valores; o placeholder e deterministico (rotulo + hash), nao carrega o segredo.
    """
    out: dict[str, Any] = {}
    secrets: dict[str, str] = {}
    who = _seal_label(label)
    for name, value in (headers or {}).items():
        if is_sensitive_header(name):
            secrets[str(name)] = str(value)
            out[name] = REDACTED
        else:
            out[name] = value
    if secrets:
        digest = hashlib.sha256(
            (who + "|" + json.dumps(secrets, sort_keys=True)).encode()).hexdigest()[:12]
        ref = "***<redacted:%s:%s>" % (who, digest)
        vault[ref] = secrets
        out[SESSION_REF_HEADER] = ref
    return out


def resolve_headers(headers: dict[str, Any] | None, vault: dict[str, Any]) -> dict[str, Any]:
    """Reidrata os placeholders de `seal_headers` para o replay (nunca para evidencia)."""
    out = dict(headers or {})
    ref = out.pop(SESSION_REF_HEADER, None)
    secrets = vault.get(ref) if isinstance(ref, str) else None
    if isinstance(secrets, dict):
        for name, value in secrets.items():
            if out.get(name) == REDACTED:
                out[name] = value
        return out
    # Compatibilidade com placeholders por valor (versoes anteriores do vault).
    for name, value in list(out.items()):
        if isinstance(value, str) and isinstance(vault.get(value), str):
            out[name] = vault[value]
    return out


def vault_transport(http, vault: dict[str, str]):
    """Transporte que resolve placeholders de sessao so no envio.

    Mantem a assinatura cheia (headers/method/body) quando o transporte de baixo a tem;
    senao degrada para o que ele aceita, como `witness.fetch` faz.
    """
    try:
        params = set(inspect.signature(http).parameters)
        var_kw = any(p.kind is p.VAR_KEYWORD
                     for p in inspect.signature(http).parameters.values())
    except (TypeError, ValueError):
        params, var_kw = {"timeout", "origin"}, False

    def transport(url, timeout=20, origin=None, headers=None, method="GET", body=None):
        kwargs: dict[str, Any] = {"timeout": timeout, "origin": origin}
        if "headers" in params or var_kw:
            kwargs["headers"] = resolve_headers(headers or {}, vault)
        if "method" in params or var_kw:
            kwargs["method"] = method
        if "body" in params or var_kw:
            kwargs["body"] = body
        return http(url, **kwargs)

    transport._profanus_vault = True  # type: ignore[attr-defined]
    return transport


@dataclass
class Account:
    name: str
    role: str = "user"
    rank: int = 0
    ident: str = ""
    login: dict[str, Any] = field(default_factory=dict)
    capture: str = "cookie"
    auth: str = "Bearer {token}"
    marker_url: str = ""
    marker_regex: str = ""
    marker: str = ""
    headers: dict[str, str] = field(default_factory=dict)
    set_cookie: list[str] = field(default_factory=list)
    ok: bool = False
    why: str = ""

    def session(self) -> dict[str, str]:
        return dict(self.headers)

    def cookie_header(self) -> str:
        return self.headers.get("Cookie", "")

    def samesite(self) -> str:
        """O SameSite do cookie de sessao, em minusculas ('' quando o servidor nao o disse)."""
        for raw in self.set_cookie:
            m = re.search(r"(?i)samesite=([a-z]+)", raw)
            if m:
                return m.group(1).lower()
        return ""

    def bearer(self) -> bool:
        return any(k.lower() == "authorization" for k in self.headers)


@dataclass
class Surface:
    base: str = ""
    idor: list[str] = field(default_factory=list)
    admin: list[str] = field(default_factory=list)
    graphql: list[str] = field(default_factory=list)
    reset: list[str] = field(default_factory=list)
    login: list[str] = field(default_factory=list)
    post: list[dict[str, Any]] = field(default_factory=list)
    admin_marker: str = ""

    def empty(self) -> bool:
        return not (self.idor or self.admin or self.graphql or self.reset or self.post)


def _cookie_jar(raw_cookies: list[str]) -> tuple[str, list[str]]:
    """(Cookie: a=b; c=d, [Set-Cookie crus]) — o que o browser faria."""
    jar: dict[str, str] = {}
    for raw in raw_cookies:
        first = str(raw).split(";", 1)[0]
        if "=" not in first:
            continue
        name, value = first.split("=", 1)
        if name.strip():
            jar[name.strip()] = value.strip()
    return "; ".join("%s=%s" % kv for kv in jar.items()), list(raw_cookies)


def _json_path(data: Any, path: str) -> str:
    cur = data
    for part in [p for p in (path or "").split(".") if p]:
        if isinstance(cur, list):
            try:
                cur = cur[int(part)]
                continue
            except (ValueError, IndexError):
                return ""
        if not isinstance(cur, dict) or part not in cur:
            return ""
        cur = cur[part]
    return "" if cur is None or isinstance(cur, (dict, list)) else str(cur)


def sign_in(acct: Account, http, timeout: int) -> Account:
    """Faz o login e guarda a sessao. Falhar o login nao e erro do run: e cobertura."""
    if not acct.login:
        acct.ok = bool(acct.headers)
        acct.why = "" if acct.ok else "sem login e sem cabecalhos estaticos"
        return acct
    req = dict(acct.login)
    resp = witness.fetch(req, http, timeout)
    if not resp.get("status"):
        acct.why = "login sem resposta (%s)" % (resp.get("error") or "timeout")
        return acct
    if int(resp["status"]) >= 400:
        acct.why = "login devolveu status %s" % resp["status"]
        return acct
    capture = (acct.capture or "cookie").strip()
    kind, _, arg = capture.partition(":")
    if kind == "cookie":
        jar, raw = _cookie_jar(resp.get("cookies") or [])
        if not jar:
            acct.why = "login sem Set-Cookie"
            return acct
        acct.headers["Cookie"] = jar
        acct.set_cookie = raw
    elif kind == "json":
        try:
            data = json.loads((resp.get("text") or "").strip() or "{}")
        except ValueError:
            acct.why = "login nao devolveu JSON"
            return acct
        token = _json_path(data, arg or "token")
        if not token:
            acct.why = "token ausente em " + (arg or "token")
            return acct
        acct.headers["Authorization"] = acct.auth.replace("{token}", token)
    elif kind == "header":
        token = (resp.get("headers") or {}).get((arg or "x-auth-token").lower(), "")
        if not token:
            acct.why = "cabecalho " + (arg or "?") + " ausente no login"
            return acct
        acct.headers["Authorization"] = acct.auth.replace("{token}", token)
    else:
        acct.why = "capture desconhecido: " + capture
        return acct
    acct.ok = bool(acct.headers)
    return acct


def mark(acct: Account, http, timeout: int) -> Account:
    """O marcador: o texto que prova que a resposta e desta conta."""
    if acct.marker or not acct.ok:
        return acct
    if not (acct.marker_url and acct.marker_regex):
        acct.why = acct.why or "sem marcador declarado (marker.url + marker.regex)"
        return acct
    resp = witness.fetch({"method": "GET", "url": acct.marker_url,
                          "headers": acct.session()}, http, timeout)
    text = resp.get("text") or ""
    try:
        m = re.search(acct.marker_regex, text)
    except re.error as e:
        acct.why = "regex do marcador invalida: " + str(e)
        return acct
    if not m:
        acct.why = "marcador nao encontrado em %s (status %s)" % (acct.marker_url, resp.get("status"))
        return acct
    acct.marker = m.group(0)
    return acct


def surface_of(spec: dict[str, Any]) -> Surface:
    s = spec.get("surface") or {}
    base = str(spec.get("base") or "")
    posts: list[dict[str, Any]] = []
    for p in (s.get("post") or []):
        if isinstance(p, dict) and p.get("url"):
            posts.append(dict(p))
    def urls(key: str) -> list[str]:
        return [subst(str(u), base) for u in (s.get(key) or []) if u]
    return Surface(base=base, idor=urls("idor"), admin=urls("admin"),
                   graphql=urls("graphql"), reset=urls("reset"), login=urls("login"),
                   post=posts, admin_marker=str(spec.get("admin_marker") or ""))


def load(spec: dict[str, Any] | None, http, timeout: int) -> tuple[list[Account], Surface]:
    """Le o intake, entra em cada conta e marca-a. Devolve (contas, superficie)."""
    if not spec:
        return [], Surface()
    base = str(spec.get("base") or "")
    out: list[Account] = []
    for raw in (spec.get("accounts") or []):
        if not isinstance(raw, dict) or not raw.get("name"):
            continue
        acct = Account(
            name=str(raw.get("name")), role=str(raw.get("role") or "user"),
            ident=str(raw.get("id") or ""),
            capture=str(raw.get("capture") or "cookie"),
            auth=str(raw.get("auth") or "Bearer {token}"),
            headers=dict(raw.get("headers") or {}),
            login=dict(raw.get("login") or {}))
        acct.rank = rank_of(acct.role)
        if acct.login:
            acct.login["url"] = subst(str(acct.login.get("url") or ""), base, acct.ident)
            if acct.login.get("body"):
                acct.login["body"] = subst(str(acct.login["body"]), base, acct.ident)
        m = raw.get("marker") or {}
        acct.marker_url = subst(str(m.get("url") or ""), base, acct.ident)
        acct.marker_regex = str(m.get("regex") or "")
        acct.marker = str(m.get("text") or "")
        sign_in(acct, http, timeout)
        mark(acct, http, timeout)
        out.append(acct)
    return out, surface_of(spec)


def evidence(accounts: list[Account], surface: Surface) -> str:
    """O que o relatorio pode mostrar do intake — sem passwords/tokens/cookies."""
    return json.dumps({
        "accounts": [{"name": a.name, "role": a.role, "rank": a.rank, "id": a.ident,
                      "ok": a.ok, "why": redact(str(a.why)), "marker": a.marker,
                      "samesite": a.samesite(), "bearer": a.bearer(),
                      "login": {"method": a.login.get("method"),
                                "url": _redact_optional(a.login.get("url")),
                                "body": redact(str(a.login.get("body") or ""))}}
                     for a in accounts],
        "surface": {"idor": [redact(u) for u in surface.idor],
                    "admin": [redact(u) for u in surface.admin],
                    "graphql": [redact(u) for u in surface.graphql],
                    "reset": [redact(u) for u in surface.reset],
                    "login": [redact(u) for u in surface.login],
                    "post": [{"url": _redact_optional(p.get("url")),
                              "body": redact(str(p.get("body") or "")),
                              "fields": redact_data(p.get("fields") or {})} for p in surface.post],
                    "admin_marker": surface.admin_marker},
    }, ensure_ascii=False, indent=1)


def lowest(accounts: list[Account]) -> list[Account]:
    ok = [a for a in accounts if a.ok]
    if not ok:
        return []
    m = min(a.rank for a in ok)
    return [a for a in ok if a.rank == m]


def highest(accounts: list[Account]) -> Account | None:
    ok = [a for a in accounts if a.ok]
    return max(ok, key=lambda a: a.rank) if ok else None


def marked(accounts: list[Account]) -> list[Account]:
    return [a for a in accounts if a.ok and a.marker]
