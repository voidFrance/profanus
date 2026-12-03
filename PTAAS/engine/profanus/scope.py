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
import re
from typing import Any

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
    _str_list(s, "methods")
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
