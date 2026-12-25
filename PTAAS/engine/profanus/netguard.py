"""Guarda de rede do motor: o alvo e de terceiro, o host e nosso.

O verificador do app fixa o IP antes de buscar. O motor busca dias depois do
`verify`, quando o DNS do cliente ja pode ter mudado — por isso a mesma regra
tem de viver AQUI, no unico ponto por onde a busca sai.

Duas coisas: (1) nenhum endereco nao-publico passa; (2) o IP e fixado antes
da conexao, para que o DNS nao mude entre a checagem e o pedido (rebinding).

Escotilha: `PROFANUS_ALLOW_PRIVATE=1` libera loopback (bench e testes locais) — SO
quando nao ha `bind()`. Num run com escopo nao ha escotilha: o motor so fala com o
conjunto de IPs que o app verificou (`bind(host, verified_ips, ports)`), e um nome que
passou a resolver para outro lado e `dns_drift`, nao uma segunda oportunidade.

Redirects nunca sao seguidos pelo `open_pinned`; quem quiser segui-los usa `fetch_following`,
que revalida cada salto (esquema, porta, host/IP) e tem teto de 3.
"""
from __future__ import annotations

import http.client
import ipaddress
import os
import socket
import ssl
from typing import Any, Callable
from urllib.parse import urljoin, urlsplit

DEFAULT_PORTS = {"http": 80, "https": 443}
MAX_BYTES = 200_000
MAX_HOPS = 3
REDIRECT_PORTS: tuple[int, ...] = (80, 443)

Resolver = Callable[[str, int], list[str]]
_RESOLVER: Resolver | None = None
_BOUND: dict[str, Any] | None = None

_NETS = tuple(ipaddress.ip_network(n) for n in (
    "0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8", "169.254.0.0/16",
    "172.16.0.0/12", "192.0.0.0/24", "192.88.99.0/24", "192.168.0.0/16", "198.18.0.0/15",
    "224.0.0.0/4", "240.0.0.0/4",
    "::/128", "::1/128", "64:ff9b::/96", "100::/64", "2001:db8::/32", "2002::/16",
    "fc00::/7", "fe80::/10", "fec0::/10", "ff00::/8",
))


class SsrfBlocked(Exception):
    """O pedido nao saiu: endereco nao-publico, nao resolve, fora do escopo ou dns_drift.

    `.reason` e o texto que o chamador regista (contem `dns_drift` quando o DNS saiu do
    conjunto verificado).
    """

    def __init__(self, reason: str = "") -> None:
        super().__init__(reason)
        self.reason = str(reason)


class SsrfResult(Exception):
    """Nao e erro de rede do alvo: o pedido nem saiu."""


def _norm(raw: str) -> str:
    """Forma canonica de um IP (v4-mapped vira v4); texto que nao e IP volta como esta."""
    try:
        ip = ipaddress.ip_address(str(raw).strip().strip("[]").split("%")[0])
    except ValueError:
        return str(raw)
    if ip.version == 6 and ip.ipv4_mapped is not None:
        ip = ip.ipv4_mapped
    return ip.compressed


def set_resolver(fn: Resolver | None) -> None:
    """Troca o resolvedor (testes). `None` volta ao getaddrinfo."""
    global _RESOLVER
    _RESOLVER = fn


def _getaddrinfo(host: str, port: int) -> list[str]:
    infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    return [str(info[4][0]) for info in infos]


def _resolve(host: str, port: int) -> list[str]:
    return list((_RESOLVER or _getaddrinfo)(host, port))


def bind(host: str, verified_ips: list[str], ports: list[int]) -> None:
    """Fixa o escopo do run: so (resolvido ∩ verified_ips), so estas portas.

    Os IPs verificados sao a autoridade (o app ja os exigiu publicos); a partir daqui
    `PROFANUS_ALLOW_PRIVATE` deixa de valer.
    """
    ips = [_norm(i) for i in verified_ips or [] if str(i).strip()]
    if not str(host or "").strip() or not ips:
        raise ValueError("bind exige host e ao menos um IP verificado")
    global _BOUND
    _BOUND = {"host": str(host).strip().lower(), "ips": tuple(dict.fromkeys(ips)),
              "ports": tuple(int(p) for p in ports or ())}


def unbind() -> None:
    global _BOUND
    _BOUND = None


def bound() -> dict[str, Any] | None:
    """Copia do escopo atual ({host, ips, ports}) ou None."""
    return None if _BOUND is None else dict(_BOUND)


def is_public(raw: str) -> bool:
    """Enderecos que so existem dentro de uma rede — negados."""
    try:
        ip = ipaddress.ip_address(str(raw).split("%")[0])
    except ValueError:
        return False
    if ip.version == 6 and ip.ipv4_mapped is not None:
        ip = ip.ipv4_mapped
    if ip.is_loopback or ip.is_private or ip.is_link_local or ip.is_multicast:
        return False
    if ip.is_reserved or ip.is_unspecified:
        return False
    return not any(ip in net for net in _NETS if net.version == ip.version)


def _host_only(raw: str) -> str:
    return str(raw or "").strip().lower().rstrip(".")


def _is_ip_literal(host: str) -> bool:
    try:
        ipaddress.ip_address(host.strip("[]").split("%")[0])
    except ValueError:
        return False
    return True


def _host_in_scope(host: str, scope_host: str) -> bool:
    """O nome tem de ser o do escopo ou um subdominio dele.

    IP literal so casa exacto: nao ha subdominio de IP, e aceitar o IP verificado
    como Host deixaria qualquer vhost desse endereco passar por escopo.
    """
    h, s = _host_only(host), _host_only(scope_host)
    if not h or not s:
        return False
    if h == s:
        return True
    if _is_ip_literal(s):
        return False
    return h.endswith("." + s)


def _resolve_bound(host: str, port: int) -> str:
    """Escopo ativo: o nome tem de ser o host vinculado (ou subdominio) E resolver
    para um endereco que o DNS de AGORA e o verify de ONTEM ambos reconhecem.

    So a interseccao de IP nao basta: sem o nome, qualquer vhost do IP verificado
    passaria por escopo. Interseccao vazia = o nome mudou de dono.
    """
    assert _BOUND is not None
    if _BOUND["ports"] and port not in _BOUND["ports"]:
        raise SsrfBlocked("porta fora do escopo: %d" % port)
    if not _host_in_scope(host, _BOUND["host"]):
        raise SsrfBlocked("host fora do escopo: %s (escopo %s)"
                          % (host, _BOUND["host"]))
    try:
        addrs = [_norm(a) for a in _resolve(host, port)]
    except (socket.gaierror, OSError) as exc:
        raise SsrfBlocked("nao resolve: " + host) from exc
    hits = [a for a in addrs if a in _BOUND["ips"]]
    if not hits:
        raise SsrfBlocked("dns_drift: %s resolve para %s, verificados %s"
                          % (host, ",".join(addrs) or "-", ",".join(_BOUND["ips"])))
    return hits[0]


def resolve_public(host: str, port: int) -> str:
    """Primeiro endereco do host, exigindo que TODOS sejam publicos.

    Com `bind()` ativo a regra e outra: interseccao com os IPs verificados.
    """
    if _BOUND is not None:
        return _resolve_bound(host, port)
    try:
        addrs = _resolve(host, port)
    except socket.gaierror as exc:
        raise SsrfBlocked("nao resolve: " + host) from exc
    if not addrs:
        raise SsrfBlocked("sem endereco: " + host)
    for addr in addrs:
        if not is_public(addr):
            raise SsrfBlocked("endereco nao-publico: " + addr + " (" + host + ")")
    return addrs[0]


def assert_public_url(url: str) -> str:
    """Levanta SsrfBlocked se a URL aponta para rede interna. Devolve o IP."""
    try:
        parts = urlsplit(url)
        port = parts.port or DEFAULT_PORTS.get(parts.scheme, 0)
    except ValueError as exc:
        raise SsrfBlocked("esquema ou porta invalida: " + url) from exc
    if parts.scheme not in DEFAULT_PORTS or not parts.hostname:
        raise SsrfBlocked("esquema ou host invalido: " + url)
    if _BOUND is None and os.environ.get("PROFANUS_ALLOW_PRIVATE") == "1":
        return parts.hostname
    return resolve_public(parts.hostname, port)


def _headers_of(pairs: list[tuple[str, str]]) -> dict[str, str]:
    """Dict de cabecalhos que NAO perde Set-Cookie repetidos (sessao + csrf): vao juntos,
    separados por "\\n", como em `witness._hdrs`."""
    out: dict[str, str] = {}
    for key, value in pairs:
        if key.lower() == "set-cookie":
            held = next((k for k in out if k.lower() == "set-cookie"), None)
            if held is not None:
                out[held] += "\n" + value
                continue
        out[key] = value
    return out


def open_pinned(url: str, timeout: int = 20, headers: dict[str, Any] | None = None,
                method: str = "GET", body: bytes | None = None,
                context: ssl.SSLContext | None = None,
                max_bytes: int = MAX_BYTES) -> tuple[int, dict, bytes]:
    """GET/POST com o IP fixado: SNI e Host seguem o nome, o socket vai no IP.

    Nao segue redirects: um 3xx e a resposta, e quem decide e chamador
    (o `Location` e prova para o motor, nao um novo salto para a rede).
    """
    try:
        parts = urlsplit(url)
        scheme = parts.scheme
        port = parts.port or DEFAULT_PORTS.get(scheme, 0)
    except ValueError as exc:
        raise SsrfBlocked("esquema ou porta invalida: " + url) from exc
    if scheme not in DEFAULT_PORTS or not parts.hostname:
        raise SsrfBlocked("esquema ou host invalido: " + url)
    host = parts.hostname
    ip = assert_public_url(url)

    target = parts.path or "/"
    if parts.query:
        target += "?" + parts.query

    if scheme == "https":
        ctx = context or ssl.create_default_context()
        conn: http.client.HTTPConnection = http.client.HTTPSConnection(
            host, port, timeout=timeout, context=ctx)
    else:
        conn = http.client.HTTPConnection(host, port, timeout=timeout)

    # connect() pede (host, port); devolvemos o IP ja validado. O handshake TLS
    # continua a verificar o certificado contra `host` (server_hostname=conn.host).
    def _connect(address, timeout=None, source_address=None):
        return socket.create_connection((ip, port), timeout, source_address)

    conn._create_connection = _connect  # noqa: SLF001 — extensao prevista da stdlib
    try:
        conn.request(method.upper(), target, body=body, headers=dict(headers or {}))
        resp = conn.getresponse()
        payload = resp.read(max_bytes)
        return resp.status, _headers_of(resp.getheaders()), payload
    finally:
        conn.close()


def _hop_ok(url: str, origin_host: str) -> None:
    """Um salto de redirect so passa com esquema http(s), porta 80/443 e destino que ja
    era nosso: o host do escopo (ou o do pedido, sem escopo) ou um subdominio dele.

    IP verificado nao e destino de redirect: o Host tem de continuar a ser o nome
    vinculado, senao o salto troca o vhost sem passar pela regra do escopo."""
    try:
        parts = urlsplit(url)
        port = parts.port or DEFAULT_PORTS.get(parts.scheme, 0)
    except ValueError as exc:
        raise SsrfBlocked("redirect invalido: " + url[:120]) from exc
    if parts.scheme not in DEFAULT_PORTS or not parts.hostname:
        raise SsrfBlocked("redirect: esquema invalido: " + url[:120])
    if port not in REDIRECT_PORTS:
        raise SsrfBlocked("redirect: porta fora de 80/443: %s" % port)
    host = parts.hostname.lower()
    scope_host = _BOUND["host"] if _BOUND is not None else origin_host
    if _host_in_scope(host, scope_host):
        return
    raise SsrfBlocked("redirect: host fora do escopo: " + host)


def fetch_following(url: str, timeout: int = 20, headers: dict[str, Any] | None = None,
                    method: str = "GET", body: bytes | None = None,
                    context: ssl.SSLContext | None = None,
                    max_hops: int = MAX_HOPS,
                    max_bytes: int = MAX_BYTES) -> tuple[int, dict, bytes, str]:
    """O unico seguidor de redirects do motor: devolve (status, headers, corpo, url_final).

    Cada salto passa por `_hop_ok` e por `open_pinned` (IP fixado de novo). Mais de
    `max_hops` saltos, ou um salto recusado, levanta SsrfBlocked. 301/302/303 viram GET sem
    corpo; Authorization/Cookie nao atravessam para outro host.
    """
    origin_host = (urlsplit(url).hostname or "").lower()
    hdrs = dict(headers or {})
    current, verb, data = url, method.upper(), body
    for hop in range(max_hops + 1):
        status, resp, payload = open_pinned(current, timeout=timeout, headers=hdrs,
                                            method=verb, body=data, context=context,
                                            max_bytes=max_bytes)
        if status not in (301, 302, 303, 307, 308):
            return status, resp, payload, current
        loc = next((v for k, v in resp.items() if k.lower() == "location"), "")
        if not loc:
            return status, resp, payload, current
        if hop >= max_hops:
            raise SsrfBlocked("redirect: mais de %d saltos" % max_hops)
        nxt = urljoin(current, loc.strip())
        _hop_ok(nxt, origin_host)
        if urlsplit(current).scheme.lower() == "https" and urlsplit(nxt).scheme.lower() == "http":
            raise SsrfBlocked("redirect: downgrade https->http recusado")
        if (urlsplit(nxt).hostname or "").lower() != (urlsplit(current).hostname or "").lower():
            from .contract import is_sensitive_header
            hdrs = {k: v for k, v in hdrs.items() if not is_sensitive_header(k)}
        if status in (301, 302, 303) and verb != "HEAD":
            verb, data = "GET", None
        current = nxt
    raise SsrfBlocked("redirect: mais de %d saltos" % max_hops)
