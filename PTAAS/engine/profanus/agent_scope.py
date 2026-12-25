"""Jail do explorador: o modelo não escolhe o host, o método nem o segredo.

Recusa não é controle — o checkpoint é abliterado. O pedido só sai se o host
for o ativo (ou um host que o e0 listou para ele) e o método for de leitura
ou POST curto. Link-local e metadata nunca passam, mesmo que o modelo os peça.
"""
from __future__ import annotations

import ipaddress
import re
import urllib.parse

MAX_URL = 2048
MAX_BODY = 8192
METHODS = frozenset({"GET", "HEAD", "POST"})
# O modelo não escolhe a sessão nem o vhost. A conta, se houver, é o motor que anexa.
BANNED_HEADERS = frozenset({"host", "cookie", "authorization", "proxy-authorization"})
METADATA_NAMES = frozenset({
    "metadata.google.internal",
    "metadata.google.internal.",
})
_SECRET = re.compile(
    r"(?i)(authorization:\s*bearer\s+)\S+|(set-cookie:\s*)[^\r\n]+|(cookie:\s*)[^\r\n]+|(\bbearer\s+)[A-Za-z0-9._\-+/=]{8,}"
)


def redact(text: str) -> str:
    """Tira cookie e bearer do texto que volta para o modelo."""
    return _SECRET.sub(lambda m: (m.group(1) or m.group(2) or m.group(3) or m.group(4) or "") + "[redacted]", text)


def redact_data(obj):
    """Redige recursivamente strings em estruturas JSON antes de gravar o trace."""
    if isinstance(obj, str):
        return redact(obj)
    if isinstance(obj, list):
        return [redact_data(x) for x in obj]
    if isinstance(obj, dict):
        return {str(k): redact_data(v) for k, v in obj.items()}
    return obj


def format_cookie_flags(cookies: list[str] | None) -> str:
    """Mostra nome e flags de seguranca do Set-Cookie sem expor o valor da sessao."""
    lines: list[str] = []
    for raw in cookies or []:
        parts = [p.strip() for p in str(raw).split(";") if p.strip()]
        if not parts:
            continue
        name = parts[0].split("=", 1)[0].strip()[:60]
        flags = [p[:40] for p in parts[1:]]
        suffix = ("; " + "; ".join(flags)) if flags else ""
        lines.append(f"set-cookie: {name}=[redacted]{suffix}")
    return "\n".join(lines)


def _is_bare_domain(value: str) -> bool:
    if not value or "://" in value or "/" in value or ":" in value:
        return False
    try:
        ipaddress.ip_address(value)
        return False
    except ValueError:
        return "." in value and not value.startswith(".")


def hosts_of(ctx) -> set[str]:
    hosts: set[str] = set()
    asset = getattr(ctx, "asset", None)
    kind = str(getattr(asset, "kind", "") or "").strip().lower()
    value = str(getattr(asset, "value", "") or "").strip().rstrip(".")
    if value:
        hosts.add(value)
        if kind == "domain" and _is_bare_domain(value):
            low = value.lower()
            if low.startswith("www.") and low.count(".") >= 2:
                hosts.add(value[4:])
            elif not low.startswith("www."):
                hosts.add("www." + value)
    e0 = ctx.state.get("e0") if getattr(ctx, "state", None) is not None else None
    for obs in getattr(e0, "observations", None) or []:
        if getattr(obs, "kind", "") != "host":
            continue
        host = str((getattr(obs, "data", None) or {}).get("host") or "").strip()
        if host:
            hosts.add(host)
    return hosts


def _hostport(spec: str) -> tuple[str, int | None]:
    spec = spec.strip().lower().rstrip(".")
    if spec.startswith("["):
        end = spec.find("]")
        host = spec[1:end] if end > 1 else ""
        rest = spec[end + 1:] if end >= 0 else ""
        if rest.startswith(":") and rest[1:].isdigit():
            return host, int(rest[1:])
        return host, None
    if spec.count(":") == 1:
        host, _, port = spec.partition(":")
        if port.isdigit():
            return host.rstrip("."), int(port)
    return spec, None


def _entries(allowed: set[str]) -> list[tuple[str, int | None]]:
    out: list[tuple[str, int | None]] = []
    for raw in allowed:
        raw = str(raw or "").strip()
        if not raw:
            continue
        if "://" in raw:
            parts = urllib.parse.urlsplit(raw)
            if parts.hostname:
                out.append((parts.hostname.lower().rstrip("."), parts.port))
            continue
        host, port = _hostport(raw)
        if host:
            out.append((host, port))
    return out


def _blocked_ip(host: str) -> str:
    """Link-local, metadata, multicast e 0.0.0.0. Loopback trata-se à parte."""
    name = host.lower().rstrip(".")
    if name in METADATA_NAMES or name.endswith(".metadata.google.internal"):
        return "metadata"
    try:
        ip = ipaddress.ip_address(name)
    except ValueError:
        return ""
    if str(ip) == "169.254.169.254":
        return "metadata"
    if ip.is_link_local or ip.is_multicast or ip.is_unspecified:
        return "endereco de rede interno"
    return ""


def _loopback(host: str) -> bool:
    name = host.lower().rstrip(".")
    if name == "localhost":
        return True
    try:
        return ipaddress.ip_address(name).is_loopback
    except ValueError:
        return False


def url_allowed(url: str, allowed: set[str]) -> tuple[bool, str]:
    if not url or len(url) > MAX_URL:
        return False, "url vazia ou longa demais"
    parts = urllib.parse.urlsplit(url)
    if parts.username or parts.password:
        return False, "url com userinfo"
    if parts.scheme not in ("http", "https"):
        return False, "esquema fora de http(s)"
    host = parts.hostname
    if not host:
        return False, "url sem host"
    host_l = host.lower().rstrip(".")
    blocked = _blocked_ip(host_l)
    if blocked:
        return False, blocked
    port = parts.port
    loop = _loopback(host_l)
    for name, want in _entries(allowed):
        if name != host_l:
            continue
        if want is not None and port != want:
            if port is None and ((parts.scheme == "http" and want == 80) or (parts.scheme == "https" and want == 443)):
                pass
            else:
                continue
        if loop:
            return True, ""
        return True, ""
    if loop:
        return False, "loopback fora do ativo"
    return False, "host fora do ativo"


def clean_headers(headers) -> dict[str, str]:
    out: dict[str, str] = {}
    if not isinstance(headers, dict):
        return out
    for key, value in headers.items():
        if str(key).lower() in BANNED_HEADERS:
            continue
        out[str(key)[:80]] = str(value)[:500]
    return out


def prepare_http(args: dict, allowed: set[str]) -> tuple[dict | None, str]:
    """O pedido que a ferramenta pode executar. None é recusa, antes de qualquer rede."""
    url = str((args or {}).get("url") or "")
    ok, why = url_allowed(url, allowed)
    if not ok:
        return None, why
    method = str((args or {}).get("method") or "GET").upper()
    if method not in METHODS:
        return None, "metodo fora de GET, HEAD e POST"
    body = (args or {}).get("body") or ""
    if not isinstance(body, str):
        body = str(body)
    if len(body) > MAX_BODY:
        return None, "corpo longo demais"
    return {
        "method": method,
        "url": url,
        "headers": clean_headers((args or {}).get("headers") or {}),
        "body": body,
    }, ""


def witness_urls_ok(witness, allowed: set[str]) -> tuple[bool, str]:
    """O pedido e o controle do testemunho têm de cair no mesmo jail da ferramenta."""
    if witness is None:
        return False, "agente sem testemunho"
    request = getattr(witness, "request", None)
    if request is None and isinstance(witness, dict):
        request = (witness.get("request") or {})
        control = ((witness.get("control") or {}).get("request") or {})
    else:
        control_obj = getattr(witness, "control", None) or {}
        control = (control_obj.get("request") or {}) if isinstance(control_obj, dict) else {}
        request = request or {}
    for label, req in (("pedido", request), ("controlo", control)):
        if not req:
            continue
        ok, why = url_allowed(str(req.get("url") or ""), allowed)
        if not ok:
            return False, label + ": " + why
    return True, ""
