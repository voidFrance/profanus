"""scope.json v1: o que o operador autorizou para um run (contrato A1).

`load_scope` valida cada campo e levanta `ScopeInvalid` em qualquer desvio: chave a mais ou
a menos, string fora de ASCII 0x20-0x7E, numero que nao seja inteiro, vetor fora de ordem.
A forma canonica e o sha256 tem de dar os mesmos bytes que `PTAAS/app/lib/scope.ts`.
"""
from __future__ import annotations

import datetime as _dt
import hashlib
import ipaddress
import json
import posixpath
import re
from typing import Any
from urllib.parse import unquote, urlsplit

VERSION = 1

_UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
_TS = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$")
_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_LABEL = re.compile(r"^(?!-)[a-z0-9-]{1,63}(?<!-)$")

_UUID_FIELDS = ("run_id", "org_id", "asset_id", "authorization_id")
_TS_FIELDS = ("window_from", "window_to", "issued_at")
_DATE_FIELDS = ("terms_version", "letter_version")
FIELDS = frozenset(("v", "mode", "profile", "asset_kind", "host", "verified_ips", "ports",
                    "methods", "exclusions", "max_rps") + _UUID_FIELDS + _TS_FIELDS + _DATE_FIELDS)


class ScopeInvalid(ValueError):
    """O scope nao cumpre o contrato A1."""


class MethodNotAllowed(ValueError):
    """O pedido usaria um verbo HTTP que o scope nao autoriza."""

    def __init__(self, method: str) -> None:
        self.method = str(method or "").upper()
        super().__init__("metodo HTTP fora do scope: " + (self.method or "-"))


HTTP_METHODS = frozenset(("GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"))
DEFAULT_METHODS = frozenset(("GET", "HEAD"))

_ACTIVE: dict[str, Any] | None = None


def set_active(scope: dict[str, Any] | None) -> None:
    """Scope do run corrente (o CLI chama); browser/witness/race consultam daqui."""
    global _ACTIVE
    _ACTIVE = scope if isinstance(scope, dict) else None


def active() -> dict[str, Any] | None:
    return _ACTIVE


def _bad_float(_s: str) -> Any:
    raise ScopeInvalid("numero nao inteiro: " + _s)


def _int(s: str) -> int:
    if s.startswith("-0"):
        raise ScopeInvalid("-0 nao permitido")
    return int(s)


def _pairs(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for k, v in pairs:
        if k in out:
            raise ScopeInvalid("chave duplicada: " + k)
        out[k] = v
    return out


def parse(text: str) -> Any:
    try:
        return json.loads(text, object_pairs_hook=_pairs, parse_float=_bad_float,
                          parse_int=_int, parse_constant=_bad_float)
    except ScopeInvalid:
        raise
    except ValueError as e:
        raise ScopeInvalid("json ilegivel: " + str(e)) from e


def _walk(o: Any, path: str = "$") -> None:
    if isinstance(o, str):
        if not all(0x20 <= ord(c) <= 0x7E for c in o):
            raise ScopeInvalid("string fora de ASCII 0x20-0x7E em " + path)
    elif isinstance(o, bool) or o is None or isinstance(o, float):
        raise ScopeInvalid("tipo nao permitido em " + path)
    elif isinstance(o, int):
        return
    elif isinstance(o, list):
        for i, x in enumerate(o):
            _walk(x, "%s[%d]" % (path, i))
    elif isinstance(o, dict):
        for k, v in o.items():
            _walk(k, path + ".<chave>")
            _walk(v, path + "." + k)
    else:
        raise ScopeInvalid("tipo nao permitido em " + path)


def _is_int(x: Any) -> bool:
    return isinstance(x, int) and not isinstance(x, bool)


def _str_list(s: dict, key: str, item_ok=None) -> list[str]:
    v = s[key]
    if not isinstance(v, list) or not all(isinstance(x, str) and x for x in v):
        raise ScopeInvalid(key + ": lista de strings nao vazias")
    if v != sorted(set(v)):
        raise ScopeInvalid(key + ": ordenada e sem repetidos")
    if item_ok:
        for x in v:
            item_ok(x)
    return v


def _ip(x: str) -> str:
    try:
        if str(ipaddress.ip_address(x)) != x:
            raise ValueError
    except ValueError:
        raise ScopeInvalid("ip invalido: " + x) from None
    return x


def _http_method(x: str) -> str:
    # Semantica dupla: um token e um verbo HTTP (maiusculas) ou uma classe conhecida
    # (minusculas). Qualquer outra coisa e erro de grafia, nao "libera tudo".
    if x not in HTTP_METHODS and x not in KNOWN_CLASSES:
        raise ScopeInvalid("methods: verbo HTTP ou classe conhecida: " + x)
    return x


def _ts(x: str) -> _dt.datetime:
    try:
        return _dt.datetime.strptime(x, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=_dt.timezone.utc)
    except ValueError:
        raise ScopeInvalid("timestamp invalido: " + x) from None


def validate(s: Any) -> dict[str, Any]:
    if not isinstance(s, dict):
        raise ScopeInvalid("scope tem de ser um objeto")
    _walk(s)
    missing, extra = FIELDS - set(s), set(s) - FIELDS
    if missing or extra:
        raise ScopeInvalid("chaves em falta %s, a mais %s" % (sorted(missing), sorted(extra)))
    if not _is_int(s["v"]) or s["v"] != VERSION:
        raise ScopeInvalid("v tem de ser 1")
    for k in _UUID_FIELDS:
        if not isinstance(s[k], str) or not _UUID.match(s[k]):
            raise ScopeInvalid(k + ": uuid em minusculas")
    for k, allowed in (("mode", ("live", "fixture")), ("profile", ("quick", "standard", "deep")),
                       ("asset_kind", ("domain", "ip"))):
        if s[k] not in allowed:
            raise ScopeInvalid(k + ": um de " + "|".join(allowed))
    for k in _TS_FIELDS:
        if not isinstance(s[k], str) or not _TS.match(s[k]):
            raise ScopeInvalid(k + ": YYYY-MM-DDTHH:MM:SSZ")
        _ts(s[k])
    if _ts(s["window_from"]) >= _ts(s["window_to"]):
        raise ScopeInvalid("window_from tem de ser anterior a window_to")
    for k in _DATE_FIELDS:
        if not isinstance(s[k], str) or not _DATE.match(s[k]):
            raise ScopeInvalid(k + ": YYYY-MM-DD")
        try:
            _dt.date.fromisoformat(s[k])
        except ValueError:
            raise ScopeInvalid(k + ": data invalida") from None
    host = s["host"]
    if not isinstance(host, str) or not host or host != host.lower() or host.endswith("."):
        raise ScopeInvalid("host: minusculas, sem ponto final")
    if s["asset_kind"] == "ip":
        _ip(host)
    elif len(host) > 253 or not all(_LABEL.match(x) for x in host.split(".")):
        raise ScopeInvalid("host: nome invalido")
    ips = _str_list(s, "verified_ips", _ip)
    if s["mode"] == "live" and not ips:
        raise ScopeInvalid("verified_ips vazio num scope live")
    ports = s["ports"]
    if (not isinstance(ports, list) or not ports or not all(_is_int(p) and 1 <= p <= 65535 for p in ports)
            or ports != sorted(set(ports))):
        raise ScopeInvalid("ports: inteiros 1-65535, ordenados, sem repetidos")
    _str_list(s, "methods", _http_method)
    _str_list(s, "exclusions")
    if not _is_int(s["max_rps"]) or s["max_rps"] < 1:
        raise ScopeInvalid("max_rps: inteiro >= 1")
    return s


def load_scope(path: str) -> dict[str, Any]:
    try:
        with open(path, encoding="utf-8") as f:
            text = f.read()
    except (OSError, UnicodeDecodeError) as e:
        raise ScopeInvalid("scope ilegivel: " + str(e)) from e
    return validate(parse(text))


def canonical(scope: dict[str, Any]) -> bytes:
    return json.dumps(scope, sort_keys=True, separators=(",", ":"), ensure_ascii=True).encode()


def sha256_hex(scope: dict[str, Any]) -> str:
    return hashlib.sha256(canonical(scope)).hexdigest()


def window_open(scope: dict[str, Any], now: _dt.datetime | float | None = None) -> bool:
    """window_from <= now < window_to (UTC). `now`: datetime, epoch em segundos ou None."""
    if now is None:
        now = _dt.datetime.now(_dt.timezone.utc)
    elif isinstance(now, (int, float)):
        now = _dt.datetime.fromtimestamp(now, _dt.timezone.utc)
    elif now.tzinfo is None:
        now = now.replace(tzinfo=_dt.timezone.utc)
    return _ts(scope["window_from"]) <= now < _ts(scope["window_to"])


def window_to_epoch(scope: dict[str, Any]) -> float:
    """`window_to` em segundos epoch (UTC) — o tecto duro do prazo de um run."""
    return _ts(scope["window_to"]).timestamp()


# --- metodos (verbos e/ou classes) e exclusoes ------------------------------
# `methods` mistura dois usos reais: verbos HTTP (app/lib/run-requests.ts:
# DEFAULT_METHODS = GET/HEAD) e nomes de classe (autorizacoes antigas:
# ["xss","sqli"]). Verbos viram allowlist de verbos; classes viram allowlist de
# classes. Vazio = GET/HEAD + todas as classes. `exclusions` sao strings livres:
# uma entrada que casa com uma classe conhecida tira essa classe; uma entrada de
# caminho/URL tira as URLs correspondentes.
KNOWN_CLASSES = frozenset((
    "headers", "cors", "cookies", "reflect", "redirect", "xss", "sqli", "ssti",
    "lfi", "crlf", "ssrf", "xxe", "cmdi", "nosqli", "upload", "idor", "bfla",
    "jwt", "csrf", "bypass403", "graphql", "massassign", "reset", "ratelimit",
    "enum", "domxss", "race", "logic",
))


def _token(value: Any) -> str:
    return str(value or "").strip().lower()


def _method_tokens(scope: dict[str, Any] | None) -> list[str]:
    if not scope:
        return []
    return [str(m).strip() for m in (scope.get("methods") or []) if str(m).strip()]


def allowed_methods(scope: dict[str, Any] | None) -> set[str]:
    """Verbos autorizados.

    - sem scope (bench/testes): todos;
    - `methods` vazio: GET/HEAD;
    - so verbos: esses verbos;
    - so classes (ou classes + verbos): os verbos listados; se nao houver nenhum
      verbo, as classes podem usar qualquer verbo que precisem.
    """
    if not scope:
        return set(HTTP_METHODS)
    tokens = _method_tokens(scope)
    if not tokens:
        return set(DEFAULT_METHODS)
    verbs = {t for t in tokens if t in HTTP_METHODS}
    if verbs:
        return verbs
    return set(HTTP_METHODS)


def method_allowed(scope: dict[str, Any] | None, method: str) -> bool:
    return str(method or "GET").strip().upper() in allowed_methods(scope)


def excluded_classes(scope: dict[str, Any] | None) -> set[str]:
    """Classes retiradas por `exclusions` (so entradas que sao nomes de classe)."""
    if not scope:
        return set()
    out: set[str] = set()
    for raw in scope.get("exclusions") or []:
        token = _token(raw)
        if not token or token.startswith(("/", "http://", "https://")):
            continue
        if token in KNOWN_CLASSES:
            out.add(token)
    return out


def allowed_classes(scope: dict[str, Any] | None) -> set[str] | None:
    """Allowlist de classes vinda de `methods` (menos exclusoes), ou None.

    None = `methods` nao lista classes (so verbos ou vazio): todas as classes valem.
    """
    if not scope:
        return None
    classes = {t for t in _method_tokens(scope) if t in KNOWN_CLASSES}
    if not classes:
        return None
    return classes - excluded_classes(scope)


def class_allowed(scope: dict[str, Any] | None, cls: str) -> bool:
    """A classe `cls` esta na allowlist de classes (se houver) e nao foi excluida."""
    name = _token(cls)
    if not name:
        return False
    if not scope:
        return True
    allowed = allowed_classes(scope)
    if allowed is not None and name not in allowed:
        return False
    return name not in excluded_classes(scope)


def host_matches(scope_host: str, host: str) -> bool:
    """O host do scope ou um subdominio dele (nunca `alvo.test.evil.com`).

    Para ativo IP vale so o endereco exacto: nao ha subdominio de IP.
    """
    base, name = _token(scope_host), _token(host)
    if not base or not name:
        return False
    if name == base:
        return True
    try:
        ipaddress.ip_address(base)
        return False
    except ValueError:
        return name.endswith("." + base)


def host_allowed(scope: dict[str, Any] | None, host: str) -> bool:
    if not scope:
        return True
    return host_matches(str(scope.get("host") or ""), host)


def _normalize_path(path: str) -> str | None:
    """Normaliza o caminho antes da checagem de exclusoes; None = invalido (falha fechada)."""
    raw = (path or "/").split("?", 1)[0].split("#", 1)[0]
    prev = raw
    for _ in range(16):
        dec = unquote(prev)
        if dec == prev:
            break
        prev = dec
    else:
        # Ainda decodificava apos o limite: falha fechada contra bypass multi-encoded.
        return None
    if "\x00" in prev:
        return None
    prev = prev.split("?", 1)[0].split("#", 1)[0].replace("\\", "/")
    parts = [seg.split(";", 1)[0] for seg in prev.split("/")]
    norm = posixpath.normpath("/" + "/".join(parts).lstrip("/"))
    if norm.startswith("//"):
        norm = "/" + norm.lstrip("/")
    return norm if norm.startswith("/") else "/" + norm


def _path_hit(path: str, exclusion: str) -> bool:
    """`/admin` cobre `/admin`, `/admin/` e `/admin/x`, mas nao `/administrator`."""
    base = _normalize_path("/" + exclusion.lstrip("/"))
    if base is None or base == "/":
        return True
    norm_path = _normalize_path(path or "/")
    if norm_path is None:
        return True
    return norm_path == base or norm_path.startswith(base.rstrip("/") + "/")


def _url_hit(url: str, exclusion: str) -> bool:
    try:
        parts = urlsplit(url)
        exc = urlsplit(exclusion)
        p_port = parts.port or (443 if parts.scheme.lower() == "https" else 80)
        e_port = exc.port or (443 if exc.scheme.lower() == "https" else 80)
    except ValueError:
        return True
    if exc.scheme:
        p_host = (parts.hostname or "").lower().rstrip(".")
        e_host = (exc.hostname or "").lower().rstrip(".")
        if (parts.scheme.lower(), p_host, p_port) != (exc.scheme.lower(), e_host, e_port):
            return False
    return _path_hit(parts.path or "/", exc.path or "/")


def url_allowed(scope: dict[str, Any] | None, url: str) -> bool:
    """A URL nao cai numa exclusao de caminho/URL do scope.

    Uma exclusao que e nome de classe nao mexe em URL. As outras entradas sao
    caminho/prefixo: `/admin` e `admin` cobrem `/admin`, `/admin/` e `/admin/x`.
    """
    if not scope:
        return True
    try:
        parts = urlsplit(url)
        scheme = (parts.scheme or "").lower()
        if scheme and scheme not in ("http", "https"):
            return False
        path = parts.path or "/"
    except ValueError:
        return False
    if _normalize_path(path) is None:
        return False
    for raw in scope.get("exclusions") or []:
        token = str(raw or "").strip()
        if not token:
            continue
        if token.lower().startswith(("http://", "https://")):
            if _url_hit(url, token):
                return False
        elif _token(token) in KNOWN_CLASSES:
            continue
        elif _path_hit(path, token):
            return False
    return True


def filter_urls(scope: dict[str, Any] | None, urls: list[str]) -> list[str]:
    """Atalho para as etapas: remove URLs excluidas, preservando a ordem."""
    return [u for u in urls if url_allowed(scope, u)]
