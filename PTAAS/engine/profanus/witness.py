"""Witness — a prova reexecutavel de um achado.

Um achado so existe quando o seu `Witness` volta a passar: o E4 reexecuta o pedido
`expect` vezes, exige o mesmo veredicto em todas, e exige que o pedido de controlo
(teste negativo) falhe o seu. E o mesmo pedido que aparece no relatorio como
"Reproduzir", o que impede o relatorio de dizer uma coisa e o codigo outra.

Sem controlo negativo, uma comparacao entre duas respostas nao prova nada: a pagina
catch-all do servidor passa por tudo. E a licao do RedAmon e da Haxset.
"""
from __future__ import annotations

import hashlib
import re
import time
import urllib.parse
from typing import Any, Callable

from . import netguard, scope as scope_mod
from .contract import Verdict, Witness

UA = "Profanus/0.2 (verificacao autorizada)"


def http_full(url: str, timeout: int = 20, origin: str | None = None,
              headers: dict[str, str] | None = None, method: str = "GET",
              body: str | bytes | None = None) -> tuple[int, dict, bytes]:
    """Transporte real: (status, headers, corpo) sem seguir redirects.

    F2: o transporte aprendeu a levar cabecalhos, metodo e corpo — sem isso o motor nao
    conseguia falar como uma conta (Cookie/Authorization) nem pedir um POST, e todas as
    classes de acesso ficavam impossiveis de provar. Os argumentos novos sao opcionais:
    quem chama `http(url, timeout=, origin=)` continua a funcionar igual.
    """
    if not scope_mod.method_allowed(scope_mod.active(), method):
        raise scope_mod.MethodNotAllowed(method)
    hdrs = {"User-Agent": UA}
    hdrs.update({str(k): str(v) for k, v in (headers or {}).items()})
    if origin and not any(k.lower() == "origin" for k in hdrs):
        hdrs["Origin"] = origin
    data = body.encode("utf-8") if isinstance(body, str) else body
    try:
        # O alvo e de terceiro: o IP e fixado antes de conectar e nenhum
        # endereco nao-publico passa (profanus/netguard.py).
        status, resp_headers, payload = netguard.open_pinned(
            url, timeout=timeout, headers=hdrs,
            method=(method or "GET").upper(), body=data)
        return status, {str(k).lower(): str(v) for k, v in resp_headers.items()}, payload
    except netguard.SsrfBlocked:
        raise                        # alvo interno: quem chama decide (evidence), nao e "sem resposta"
    except Exception:                                    # noqa: BLE001 — timeout/DNS
        return 0, {}, b""


def _hdrs(msg) -> dict[str, str]:
    """Dict de cabecalhos, com os Set-Cookie todos (um dict simples perde os repetidos,
    e uma sessao costuma trazer dois: a sessao e o csrf)."""
    d = {str(k): str(v) for k, v in msg.items()}
    allc = msg.get_all("set-cookie") if hasattr(msg, "get_all") else None
    if allc:
        d["set-cookie"] = "\n".join(str(c) for c in allc)
    return d


def _cookies_of(headers) -> list[str]:
    """A lista de Set-Cookie, venha ela de um Message ou do dict do `_hdrs`."""
    if hasattr(headers, "get_all"):
        return [str(c) for c in (headers.get_all("set-cookie") or [])]
    if not headers:
        return []
    low = {str(k).lower(): str(v) for k, v in headers.items()}
    raw = low.get("set-cookie") or ""
    return [c.strip() for c in raw.split("\n") if c.strip()]


def fetch(request: dict[str, Any], http: Callable | None = None,
          timeout: int = 20, scope: dict | None = None) -> dict[str, Any]:
    """Executa o pedido do testemunho e devolve a resposta normalizada."""
    fn = http or http_full
    sc = scope if scope is not None else scope_mod.active()
    method = str(request.get("method") or "GET").upper()
    t0 = time.monotonic()
    if not scope_mod.method_allowed(sc, method):
        return {"status": 0, "headers": {}, "body": b"", "cookies": [],
                "error": "metodo HTTP fora do scope: " + method,
                "sha": hashlib.sha256(b"").hexdigest()[:16], "excerpt": "",
                "len": 0, "elapsed": 0.0}
    url = str(request.get("url") or "")
    if sc is not None:
        try:
            parts = urllib.parse.urlsplit(url)
            scheme = (parts.scheme or "").lower()
            host = (parts.hostname or "").lower()
            port = parts.port or (443 if scheme == "https" else 80)
        except ValueError:
            scheme, host, port = "", "", 0
        if scheme not in ("http", "https") or not host:
            return {"status": 0, "headers": {}, "body": b"", "cookies": [],
                    "error": "esquema ou host invalido: " + url[:80],
                    "sha": hashlib.sha256(b"").hexdigest()[:16], "excerpt": "",
                    "len": 0, "elapsed": 0.0}
        if not scope_mod.host_allowed(sc, host):
            return {"status": 0, "headers": {}, "body": b"", "cookies": [],
                    "error": "host fora do scope: " + host,
                    "sha": hashlib.sha256(b"").hexdigest()[:16], "excerpt": "",
                    "len": 0, "elapsed": 0.0}
        if sc.get("ports") and port not in sc["ports"]:
            return {"status": 0, "headers": {}, "body": b"", "cookies": [],
                    "error": "porta fora do scope: %d" % port,
                    "sha": hashlib.sha256(b"").hexdigest()[:16], "excerpt": "",
                    "len": 0, "elapsed": 0.0}
        if not scope_mod.url_allowed(sc, url):
            return {"status": 0, "headers": {}, "body": b"", "cookies": [],
                    "error": "url excluida pelo scope: " + url[:80],
                    "sha": hashlib.sha256(b"").hexdigest()[:16], "excerpt": "",
                    "len": 0, "elapsed": 0.0}
    origin = request.get("origin")
    hdrs = request.get("headers") or {}
    if not origin:
        for name, value in hdrs.items():
            if str(name).lower() == "origin":
                origin = value
    # F2: o pedido do testemunho leva o que trouxer — metodo, cabecalhos (a sessao da conta)
    # e corpo. Um transporte que nao os aceite (o `http` com ritmo, um duplo de teste)
    # recebe so o que a sua assinatura declara, e nada parte.
    kw: dict[str, Any] = {"timeout": timeout, "origin": origin}
    try:
        params = inspect.signature(fn).parameters
        accepts = set(params)
        var_kw = any(p.kind is p.VAR_KEYWORD for p in params.values())
    except (TypeError, ValueError):
        accepts, var_kw = {"timeout", "origin"}, False
    # `**kw` conta como aceitar: um wrapper com ritmo (o do E3) recebe o resto por ali.
    # Sem isto, a sessao de uma conta nao chegava a sonda nenhuma (medido no DVWA).
    if hdrs and ("headers" in accepts or var_kw):
        kw["headers"] = hdrs
    if method != "GET" and ("method" in accepts or var_kw):
        kw["method"] = method
    if request.get("body") not in (None, "") and ("body" in accepts or var_kw):
        kw["body"] = request["body"]
    try:
        status, headers, body = fn(url, **kw)
    except Exception as e:                               # noqa: BLE001
        return {"status": 0, "headers": {}, "body": b"", "error": repr(e)[:120],
                "sha": hashlib.sha256(b"").hexdigest()[:16], "excerpt": "",
                "elapsed": round(time.monotonic() - t0, 3)}
    elapsed = round(time.monotonic() - t0, 3)
    if isinstance(body, str):
        body = body.encode("utf-8", "replace")
    text = body.decode("utf-8", "replace")
    cookies = _cookies_of(headers)
    return {"status": int(status or 0),
            "cookies": cookies,
            "headers": {str(k).lower(): str(v) for k, v in (headers or {}).items()},
            "body": body, "text": text,
            "sha": hashlib.sha256(body).hexdigest()[:16],
            "excerpt": " ".join(text.split())[:300],
            "len": len(body), "elapsed": elapsed}


def _text(resp: dict) -> str:
    return resp.get("text") or ""


# --- verificadores ---------------------------------------------------------
# Cada um devolve (ok, razao). `expect` vem do Witness; `resp` e a resposta.

def _v_header_absent(expect: dict, resp: dict) -> tuple[bool, str]:
    name = str(expect.get("header") or "").lower()
    if resp["status"] == 0:
        return False, "sem resposta (status 0)"
    if name in resp["headers"]:
        return False, "header presente: " + name + "=" + resp["headers"][name][:80]
    return True, "header ausente: " + name


def _v_header_value(expect: dict, resp: dict) -> tuple[bool, str]:
    name = str(expect.get("header") or "").lower()
    want = str(expect.get("value") or "")
    got = resp["headers"].get(name, "")
    if not got:
        return False, "header ausente: " + name
    if expect.get("equals"):
        return (got.strip() == want, name + "=" + got[:80])
    return (want.lower() in got.lower(), name + "=" + got[:80])


def _v_cors_reflect(expect: dict, resp: dict) -> tuple[bool, str]:
    origin = str(expect.get("origin") or "")
    acao = resp["headers"].get("access-control-allow-origin", "")
    acac = resp["headers"].get("access-control-allow-credentials", "").lower()
    if expect.get("wildcard_with_credentials"):
        ok = acao == "*" and acac == "true"
        return ok, "acao=" + (acao or "-") + " acac=" + (acac or "-")
    # r09 do corpus: reflexo com `ACAC: false` nao e achado — o browser nao manda
    # credenciais, o atacante le o que ja era publico. Exigir credenciais e o que separa
    # "CORS reflete qualquer origem" de ruido (RESEARCH-ANTI-FP, P0-6).
    ok = bool(origin) and acao in (origin, "*") and acac == "true"
    return ok, "acao=" + (acao or "-") + " acac=" + (acac or "-")


def _v_location_host(expect: dict, resp: dict) -> tuple[bool, str]:
    loc = resp["headers"].get("location", "")
    host = str(expect.get("host") or "").lower()
    if not loc:
        return False, "sem Location (status " + str(resp["status"]) + ")"
    try:
        got = (urllib.parse.urlsplit(loc).hostname or "").lower()
    except ValueError:
        got = ""
    return got == host, "Location=" + loc[:120]


def _v_marker_echo(expect: dict, resp: dict) -> tuple[bool, str]:
    marker = str(expect.get("marker") or "")
    body = _text(resp)
    if not marker:
        return False, "sem marcador"
    if marker not in body:
        return False, "marcador ausente na resposta"
    if expect.get("raw"):
        escaped = (marker.replace("&", "&amp;").replace("<", "&lt;")
                   .replace(">", "&gt;").replace('"', "&quot;").replace("'", "&#"))
        if escaped != marker and escaped in body and marker not in body.replace(escaped, ""):
            return False, "marcador so aparece codificado (HTML-escaped)"
    return True, "marcador ecoado" + (" sem escape" if expect.get("raw") else "")


MAX_REGEX_LEN = 200


def _safe_search(pattern: str, text: str, flags: int = 0):
    if not pattern or len(pattern) > MAX_REGEX_LEN:
        return None
    return re.search(pattern, text, flags)


def _v_header_regex(expect: dict, resp: dict) -> tuple[bool, str]:
    name = str(expect.get("header") or "").lower()
    got = resp["headers"].get(name, "")
    pattern = str(expect.get("regex") or "")
    if not got:
        return False, "header ausente: " + name
    if len(pattern) > MAX_REGEX_LEN:
        return False, "regex muito longa"
    m = _safe_search(pattern, got)
    return bool(m), name + "=" + got[:80]


def _v_max_age_lt(expect: dict, resp: dict) -> tuple[bool, str]:
    got = resp["headers"].get(str(expect.get("header") or "strict-transport-security").lower(), "")
    if not got:
        return False, "header ausente"
    m = re.search(r"max-age=([0-9]+)", got)
    if not m:
        return False, "sem max-age: " + got[:80]
    lt = int(expect.get("lt") or 15552000)
    value = int(m.group(1))
    return value < lt, "max-age=" + str(value) + (" < " if value < lt else " >= ") + str(lt)


def _v_header_weak(expect: dict, resp: dict) -> tuple[bool, str]:
    """Vale quando o header falta OU quando o valor casa a regex (ex.: nao comeca por nosniff)."""
    name = str(expect.get("header") or "").lower()
    got = resp["headers"].get(name, "")
    if not got:
        return True, "header ausente: " + name
    pattern = str(expect.get("regex") or "")
    if pattern and _safe_search(pattern, got):
        return True, name + "=" + got[:80]
    return False, name + "=" + got[:80]


def _v_framing(expect: dict, resp: dict) -> tuple[bool, str]:
    """Sem X-Frame-Options util e sem frame-ancestors no CSP: a pagina e emolduravel."""
    xfo = resp["headers"].get("x-frame-options", "").strip().lower()
    csp = resp["headers"].get("content-security-policy", "").lower()
    if xfo in ("deny", "sameorigin"):
        return False, "x-frame-options=" + xfo
    if "frame-ancestors" in csp and "frame-ancestors 'none'" in csp:
        return False, "csp frame-ancestors 'none'"
    if "frame-ancestors" in csp and "frame-ancestors *" not in csp:
        return False, "csp com frame-ancestors restrito"
    return True, "xfo=" + (xfo or "-") + " csp_frame_ancestors=" + ("sim" if "frame-ancestors" in csp else "nao")


def _v_cookie_flag(expect: dict, resp: dict) -> tuple[bool, str]:
    name = str(expect.get("cookie") or "").lower()
    flag = str(expect.get("flag") or "secure").lower()
    want = bool(expect.get("present", True))
    found = [c for c in resp.get("cookies") or [] if c.split("=", 1)[0].strip().lower() == name]
    if not found:
        return False, "cookie ausente na resposta: " + name
    raw = found[-1]
    has = flag in raw.lower()
    return has == want, "cookie " + name + (" tem " if has else " sem ") + flag


def _v_status(expect: dict, resp: dict) -> tuple[bool, str]:
    want = expect.get("status")
    wants = want if isinstance(want, list) else [want]
    return resp["status"] in [int(w) for w in wants if w is not None], "status " + str(resp["status"])


def _v_body_contains(expect: dict, resp: dict) -> tuple[bool, str]:
    needle = str(expect.get("contains") or "")
    return (needle in _text(resp)), ("contem " if needle in _text(resp) else "nao contem ") + needle[:60]


def _v_catchall(expect: dict, resp: dict) -> tuple[bool, str]:
    """Só interessa quando a resposta NAO e igual ao caminho impossivel (o controlo)."""
    ctrl = str(expect.get("control_sha") or "")
    return resp["sha"] != ctrl, "sha=" + resp["sha"] + " controlo=" + (ctrl or "-")


# --- verificadores de injectcao (F1) -------------------------------------
# Os de comparacao recebem tambem o pedido irmao (`other`) e a linha de base (`base`),
# que o `verify` busca lado a lado com o testemunho: um unico pedido nao prova uma diferenca.

DB_ERRORS = [
    r"you have an error in your sql syntax", r"warning: mysqli?_",
    r"unclosed quotation mark after the character string", r"quoted string not properly terminated",
    r"pg_query\(\)|pg_exec\(\)|postgresql.{0,40}error",
    r"ora-0\d{4}", r"microsoft ole db provider for (sql server|odbc)",
    r"sqlite3?\.(operationalerror|programmingerror)", r"syntax error at or near",
    r"sqlstate\[", r"odbc sql server driver", r"near \".*\": syntax error",
]


def _v_verbatim(expect: dict, resp: dict, other: dict | None = None, base: dict | None = None) -> tuple[bool, str]:
    """O payload aparece tal e qual, sem escape: a prova estatica de que quebra o contexto."""
    needle = str(expect.get("needle") or "")
    if not needle:
        return False, "sem agulha"
    text = _text(resp)
    if needle in text:
        return True, "payload verbatim: " + needle[:60]
    esc = (needle.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
           .replace('"', "&quot;").replace("'", "&#039;"))
    if esc in text:
        return False, "payload so aparece escapado"
    return False, "payload ausente da resposta"


def _v_error_signature(expect: dict, resp: dict, other: dict | None = None, base: dict | None = None) -> tuple[bool, str]:
    """Assinatura de erro de SGBD no corpo. O controlo benigno nao a pode ter."""
    pats = list(expect.get("patterns") or DB_ERRORS)[:25]
    text = _text(resp)[:50_000]
    for p in pats:
        m = _safe_search(str(p), text, re.I)
        if m:
            return True, "erro de SGBD: " + " ".join(m.group(0).split())[:60]
    return False, "sem assinatura de erro de SGBD"


def _v_bool_diff(expect: dict, resp: dict, other: dict | None = None, base: dict | None = None) -> tuple[bool, str]:
    """`true` responde como a base e `false` diverge dela: diferenca estavel, nao ruido."""
    other = other or {}
    if resp.get("status") == 0 or other.get("status", 0) == 0:
        return False, "sem resposta (status 0)"
    delta = abs(resp.get("len", 0) - other.get("len", 0))
    need = int(expect.get("min_delta") or 20)
    base_ok, base_why = True, "sem base"
    if base and base.get("len"):
        tol = max(10, int(float(expect.get("tol") or 0.02) * base["len"]))
        base_ok = abs(resp["len"] - base["len"]) <= tol
        base_why = "base=%d tol=%d" % (base["len"], tol)
    ok = bool(delta >= need and resp.get("sha") != other.get("sha") and base_ok)
    return ok, "len(%d vs %d) delta=%d >= %d; %s" % (resp.get("len", 0), other.get("len", 0),
                                                      delta, need, base_why)


def _v_time_delta(expect: dict, resp: dict, other: dict | None = None, base: dict | None = None) -> tuple[bool, str]:
    """O payload atrasou e o controlo nao: tempo como canal (SQLi/CMDi cega)."""
    other = other or {}
    need = float(expect.get("min_seconds") or 4.0)
    ceiling = float(expect.get("control_max") or 2.5)
    got = float(resp.get("elapsed") or 0.0)
    ctrl = float(other.get("elapsed") or 0.0)
    ok = got >= need and ctrl <= ceiling
    return ok, "payload=%.2fs (>=%.1f) controlo=%.2fs (<=%.1f)" % (got, need, ctrl, ceiling)


def _v_oast_hit(expect: dict, resp: dict, other: dict | None = None, base: dict | None = None) -> tuple[bool, str]:
    """Marcador: o `verify` preenche `resp['hit']` com o resultado da poll o OAST."""
    if resp.get("hit"):
        return True, str(resp.get("hit_why") or "call-back recebido")
    return False, str(resp.get("hit_why") or "sem call-back")


def _v_len_lt(expect: dict, resp: dict, other: dict | None = None, base: dict | None = None) -> tuple[bool, str]:
    """Resposta muito menor que a base (ex.: extracao que falha em silencio)."""
    if not (base and base.get("len")):
        return False, "sem base"
    ratio = float(resp.get("len", 0)) / float(base["len"] or 1)
    lim = float(expect.get("max_ratio") or 0.5)
    return ratio <= lim, "len=%d base=%d razao=%.2f" % (resp.get("len", 0), base["len"], ratio)


def _v_context(expect: dict, resp: dict) -> tuple[bool, str]:
    """O reflexo caiu no contexto em que o payload EXECUTA? (r25 do corpus)

    E a mesma regra que o probe de XSS aplica (`probes.context_at` + `COMPAT`): um
    `<script>` refletido dentro de um atributo citado nao executa, e por isso nao e XSS por
    mais verbatim que seja. Sem isto, `verbatim` sozinho da falso positivo.
    """
    from . import probes
    needle = str(expect.get("needle") or "")
    text = _text(resp)
    if not needle or needle not in text:
        return False, "payload ausente do corpo"
    where = probes.context_at(text, needle)
    want = str(expect.get("payload_context") or "html")
    allow = probes.COMPAT.get(want, {want})
    return where in allow, "contexto " + (where or "?") + " (payload pede " + want + ")"


VERIFIERS: dict[str, Callable[..., tuple[bool, str]]] = {
    "header_absent": _v_header_absent,
    "context": _v_context,
    "header_value": _v_header_value,
    "cors_reflect": _v_cors_reflect,
    "location_host": _v_location_host,
    "marker_echo": _v_marker_echo,
    "header_regex": _v_header_regex,
    "max_age_lt": _v_max_age_lt,
    "cookie_flag": _v_cookie_flag,
    "header_weak": _v_header_weak,
    "framing": _v_framing,
    "status": _v_status,
    "body_contains": _v_body_contains,
    "catchall": _v_catchall,
    "verbatim": _v_verbatim,
    "error_signature": _v_error_signature,
    "bool_diff": _v_bool_diff,
    "time_delta": _v_time_delta,
    "oast_hit": _v_oast_hit,
    "len_lt": _v_len_lt,
}


import inspect

_ARITY: dict[str, int] = {}


def _arity(verifier: str) -> int:
    """Quantos argumentos posicionais o verificador aceita (2 = classico, 4 = com comparacao)."""
    if verifier not in _ARITY:
        fn = VERIFIERS.get(verifier)
        try:
            _ARITY[verifier] = len([p for p in inspect.signature(fn).parameters.values()
                                    if p.kind in (p.POSITIONAL_ONLY, p.POSITIONAL_OR_KEYWORD)])
        except (TypeError, ValueError):
            _ARITY[verifier] = 2
    return _ARITY[verifier]


def check(verifier: str, expect: dict, resp: dict, other: dict | None = None,
          base: dict | None = None) -> tuple[bool, str]:
    fn = VERIFIERS.get(verifier)
    if fn is None:
        return False, "verificador desconhecido: " + str(verifier)
    try:
        if _arity(verifier) >= 4:
            return fn(expect or {}, resp, other, base)
        return fn(expect or {}, resp)
    except Exception as e:                               # noqa: BLE001
        return False, "verificador caiu: " + repr(e)[:80]


def replace_param(url: str, name: str, value: str) -> str:
    """Troca (ou acrescenta) um parametro na query, sem duplicar e sem estragar o resto."""
    try:
        parts = urllib.parse.urlsplit(url)
        q = [(k, v) for k, v in urllib.parse.parse_qsl(parts.query, keep_blank_values=True)]
        if any(k == name for k, _ in q):
            q = [(k, value if k == name else v) for k, v in q]
        else:
            q.append((name, value))
        return urllib.parse.urlunsplit((parts.scheme, parts.netloc, parts.path,
                                        urllib.parse.urlencode(q), parts.fragment))
    except Exception:                                    # noqa: BLE001
        return url


def _browser_url_ok(url: str, scope: dict | None = None) -> tuple[bool, str]:
    """Um testemunho de browser so navega http(s), sem opcao de chromium e dentro do scope."""
    if url.startswith("-"):
        return False, "URL de browser nao pode comecar por '-': " + url[:80]
    try:
        parts = urllib.parse.urlsplit(url)
        port = parts.port or (443 if (parts.scheme or "").lower() == "https" else 80)
    except ValueError:
        return False, "URL de browser invalida: " + url[:80]
    if (parts.scheme or "").lower() not in ("http", "https") or not parts.hostname:
        return False, "browser so http/https: " + url[:80]
    sc = scope if scope is not None else scope_mod.active()
    if not scope_mod.method_allowed(sc, "GET"):
        return False, "metodo GET fora do scope"
    host = (parts.hostname or "").lower()
    if sc is not None:
        if not scope_mod.host_allowed(sc, host):
            return False, "host fora do escopo: " + host
        if sc.get("ports") and port not in sc["ports"]:
            return False, "porta fora do escopo: %d" % port
        if not scope_mod.url_allowed(sc, url):
            return False, "url excluida pelo escopo: " + url[:80]
    bound = netguard.bound()
    if bound is not None:
        if not scope_mod.host_matches(str(bound.get("host") or ""), host):
            return False, "host fora do escopo: " + host
        if bound.get("ports") and port not in bound["ports"]:
            return False, "porta fora do escopo: %d" % port
        try:
            netguard.assert_public_url(url)
        except Exception as e:                            # noqa: BLE001
            return False, repr(e)[:120]
    elif host not in ("127.0.0.1", "localhost", "::1"):
        # Sem escopo (bench/testes) o netguard ainda exige endereco publico; loopback e
        # o laboratorio local e ja e isolado pelo bwrap do browser.
        try:
            netguard.assert_public_url(url)
        except Exception as e:                            # noqa: BLE001
            return False, repr(e)[:120]
    return True, ""


def _one(w: Witness, http: Callable | None, timeout: int, oast=None, driver=None,
        scope: dict | None = None) -> dict:
    """Uma amostra do testemunho, com o irmao e a base que a prova exigir."""
    sc = scope if scope is not None else scope_mod.active()
    exp = w.expect or {}
    token = str(exp.get("token") or "")
    oasty = w.verifier == "oast_hit" and oast is not None
    before = oast.count(token) if oasty else 0
    t0 = time.monotonic()
    # F3/F5: um testemunho `kind="browser"` reproduz-se SEMPRE num browser, qualquer que
    # seja o verifier. Antes o driver so era usado dentro do ramo `oast_hit` — um login por
    # JavaScript caia no urllib, que nao corre JS, e o "replay" via a pagina antes do JS
    # (medido: DOM XSS passava, login falhava sem motivo).
    if w.kind == "browser" and driver is not None:
        # Um login com segundo fator manda `{totp}` no URL: o codigo gera-se AGORA, uma vez
        # por execucao. Um codigo de 30 s nao sobrevive a duas amostras, e um servidor
        # decente recusa-o repetido — sem isto, o replay de um login nao prova nada.
        target = str(w.request.get("url") or "")
        secret = str(exp.get("totp_secret") or "")
        if secret and "{totp}" in target:
            from .login import totp
            target = target.replace("{totp}", totp(secret))
        url_ok, url_why = _browser_url_ok(target, sc)
        if not url_ok:
            # Falha fechada: o driver (chromium) nao chega a ver a URL.
            return {"ok": False, "why": "URL de browser recusada: " + url_why,
                    "status": 0, "sha": hashlib.sha256(b"").hexdigest()[:16],
                    "excerpt": "", "elapsed": 0.0}
        dom, status, secs, err = driver(target)
        body = (dom or "").encode()
        r = {"status": status, "headers": {}, "body": body, "text": dom or "",
             "sha": hashlib.sha256(body).hexdigest()[:16],
             "excerpt": " ".join((dom or "").split())[:300], "len": len(body),
             "elapsed": secs, "error": err}
    else:
        r = fetch(w.request, http, timeout, scope=sc)
    if oasty and oast is not None:
        hits = oast.wait_for(token, before + 1, float(exp.get("wait") or 20))
        last = (hits[-1] if hits else {}) or {}
        r["hit"] = len(hits) > before
        r["hit_why"] = (("call-back %d->%d via %s de %s em %.1fs"
                          % (before, len(hits), last.get("protocol", "?"),
                             last.get("remote-address", "?"), time.monotonic() - t0))
                         if r["hit"] else "sem call-back para " + token)
        ok, why = check(w.verifier, exp, r)
        return {"ok": bool(ok), "why": why, "status": r["status"], "sha": r["sha"],
                "excerpt": r["excerpt"], "elapsed": r.get("elapsed"), "hit": bool(r["hit"])}
    other = (fetch(w.compare.get("request") or {}, http, timeout, scope=sc)
             if w.compare else None)
    base = None
    if exp.get("baseline_url"):
        base = fetch({"method": "GET", "url": str(exp["baseline_url"])}, http, timeout,
                     scope=sc)
    ok, why = check(w.verifier, exp, r, other, base)
    return {"ok": bool(ok), "why": why, "status": r["status"], "sha": r["sha"],
            "excerpt": r["excerpt"], "elapsed": r.get("elapsed"),
            "other_status": (other or {}).get("status"),
            "other_elapsed": (other or {}).get("elapsed")}


def verify(w: Witness, http: Callable | None = None, timeout: int = 20,
           samples: int | None = None, oast=None, driver=None,
           scope: dict | None = None) -> Verdict:
    """Reexecuta o testemunho N vezes e o controlo N vezes. Passa so se for 2/2 e 0/2."""
    from .contract import _now
    sc = scope if scope is not None else scope_mod.active()
    n = max(1, int(samples or w.samples or 2))
    runs: list[dict] = [_one(w, http, timeout, oast, driver, sc) for _ in range(n)]
    ctrl_runs: list[dict] = []
    ctrl = w.control or None
    if ctrl:
        cw = Witness(kind=w.kind, verifier=w.verifier, request=ctrl.get("request") or {},
                     expect=ctrl.get("expect") or {}, compare=ctrl.get("compare"),
                     control=None, samples=1)
        for _ in range(n):
            # no controlo, ok=True significa "o controlo tambem passou" => o teste nao morde.
            ctrl_runs.append(_one(cw, http, timeout, oast, driver, sc))
    witness_ok = bool(runs) and all(r["ok"] for r in runs)
    control_ok = (not ctrl_runs) or all(not r["ok"] for r in ctrl_runs)
    if not witness_ok:
        reason = "testemunho falhou: " + (runs[-1]["why"] if runs else "sem execucao")
    elif not control_ok:
        reason = "controlo negativo tambem passou (catch-all): " + ctrl_runs[-1]["why"]
    else:
        reason = "testemunho " + str(sum(1 for r in runs if r["ok"])) + "/" + str(n)
        reason += (" e controlo 0/" + str(n)) if ctrl_runs else " (sem pedido de controlo)"
        if runs and runs[-1].get("why"):
            reason += ": " + runs[-1]["why"]
    return Verdict(ok=witness_ok and control_ok, verifier=w.verifier, reason=reason,
                   runs=runs, control_runs=ctrl_runs, samples=n, at=_now())
