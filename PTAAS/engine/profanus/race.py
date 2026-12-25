"""A corrida: N pedidos identicos que chegam juntos, e a prova do que se perdeu.

Um ataque "em paralelo" com threads tem uma janela de milissegundos, e um servidor rapido
fecha a corrida antes do segundo pedido. O single-packet fecha a janela no write: abrem-se N
sockets, escreve-se em cada um o pedido MENOS os ultimos bytes, e o ultimo pedaco de todos e
escrito em lockstep. A janela e a diferenca entre o primeiro e o ultimo write — e e isso que
se mede, porque sem numero a palavra "simultaneo" nao quer dizer nada.

A prova de um achado de corrida nao e a resposta do pedido: e o ESTADO lido depois. Por isso
o testemunho e um GET do recurso ("o contador subiu menos do que N") e o controlo e o mesmo
GET num recurso irmao que leva lock ("o contador subiu exactamente N").
"""
from __future__ import annotations

import hashlib
import re
import socket
import ssl
import time
import urllib.parse
from typing import Any

from . import netguard, scope as scope_mod, witness

UA = "Profanus-race/1.0"
TAIL = "\r\n"            # o pedaco que fica para o fim: fecha a linha final do pedido


def _target(url: str) -> tuple[bool, str, int, str]:
    p = urllib.parse.urlsplit(url)
    tls = (p.scheme or "http").lower() == "https"
    host = p.hostname or ""
    port = p.port or (443 if tls else 80)
    path = (p.path or "/") + (("?" + p.query) if p.query else "")
    return tls, host, int(port), path


def _pin(url: str, scope: dict | None = None) -> str:
    """Valida a URL e devolve o IP fixado pelo netguard para TODOS os sockets da corrida.

    Nada de DNS cru: sem isto, N sockets podiam resolver para enderecos diferentes (ou
    para dentro da rede) entre a checagem e o connect.
    """
    if url.startswith("-"):
        raise netguard.SsrfBlocked("url invalida: " + url[:120])
    try:
        parts = urllib.parse.urlsplit(url)
        port = parts.port or (443 if (parts.scheme or "").lower() == "https" else 80)
    except ValueError as exc:
        raise netguard.SsrfBlocked("url invalida: " + url[:120]) from exc
    if (parts.scheme or "").lower() not in ("http", "https") or not parts.hostname:
        raise netguard.SsrfBlocked("esquema ou host invalido: " + url[:120])
    sc = scope if scope is not None else scope_mod.active()
    host = (parts.hostname or "").lower()
    if sc is not None:
        if not scope_mod.host_allowed(sc, host):
            raise netguard.SsrfBlocked("host fora do escopo: " + host)
        if sc.get("ports") and port not in sc["ports"]:
            raise netguard.SsrfBlocked("porta fora do escopo: %d" % port)
        if not scope_mod.url_allowed(sc, url):
            raise netguard.SsrfBlocked("url excluida pelo escopo: " + url[:120])
    bound = netguard.bound()
    if bound is not None:
        if not scope_mod.host_matches(str(bound.get("host") or ""), host):
            raise netguard.SsrfBlocked("host fora do escopo: " + host)
        if bound.get("ports") and port not in bound["ports"]:
            raise netguard.SsrfBlocked("porta fora do escopo: %d" % port)
    return netguard.assert_public_url(url)


MAX_HEAD_BYTES = 64 * 1024
MAX_BODY_BYTES = 200 * 1024


def _request(method: str, path: str, host: str, headers: dict | None, body: Any) -> bytes:
    def _clean(val: Any, label: str) -> str:
        s = str(val or "")
        if "\r" in s or "\n" in s or "\x00" in s:
            raise ValueError("CRLF invalido em " + label)
        return s

    data = body.encode("utf-8") if isinstance(body, str) else (body or b"")
    head = ["%s %s HTTP/1.1" % (_clean((method or "POST").upper(), "method"), _clean(path, "path")),
            "Host: " + _clean(host, "host"), "User-Agent: " + UA,
            "Accept: */*", "Connection: keep-alive"]
    for k, v in (headers or {}).items():
        kl = str(k).lower()
        if kl in ("content-length", "transfer-encoding", "host"):
            continue
        head.append("%s: %s" % (_clean(k, "header"), _clean(v, "header-value")))
    if data:
        head.append("Content-Length: %d" % len(data))
    return ("\r\n".join(head) + "\r\n\r\n").encode() + data


def _read(sock: socket.socket, deadline: float) -> dict:
    """Le uma resposta HTTP/1.1 com teto de bytes (cabecalhos e corpo). Nunca rebenta."""
    buf = b""
    try:
        while b"\r\n\r\n" not in buf and len(buf) < MAX_HEAD_BYTES and time.monotonic() < deadline:
            chunk = sock.recv(min(65536, MAX_HEAD_BYTES - len(buf)))
            if not chunk:
                break
            buf += chunk
        head, _, rest = buf.partition(b"\r\n\r\n")
        m = re.match(rb"HTTP/1\.[01] (\d{3})", head)
        status = int(m.group(1)) if m else 0
        clen = 0
        for line in head.split(b"\r\n")[1:]:
            key, _, value = line.partition(b":")
            if key.strip().lower() == b"content-length":
                try:
                    clen = min(MAX_BODY_BYTES, max(0, int(value.strip() or 0)))
                except ValueError:
                    clen = 0
        rest = rest[:MAX_BODY_BYTES]
        while len(rest) < clen and len(rest) < MAX_BODY_BYTES and time.monotonic() < deadline:
            chunk = sock.recv(min(65536, MAX_BODY_BYTES - len(rest)))
            if not chunk:
                break
            rest += chunk
    except (OSError, ssl.SSLError):
        pass
    text = rest[:4000].decode("utf-8", "replace")
    return {"status": status, "len": len(rest),
            "sha": hashlib.sha256(rest).hexdigest()[:16], "text": text}


def _connect(tls: bool, host: str, port: int, timeout: float, ip: str = "") -> socket.socket:
    # O socket vai no IP ja validado; SNI/Host continuam a ser o nome do alvo.
    sock = socket.create_connection((ip or host, port), timeout=timeout)
    sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
    if tls:
        ctx = ssl.create_default_context()
        sock = ctx.wrap_socket(sock, server_hostname=host)
    return sock


def rtt(url: str, timeout: float = 8.0, scope: dict | None = None) -> float:
    """O tempo de ida-e-volta de UM pedido simples: a escala contra a qual a janela se mede."""
    sc = scope if scope is not None else scope_mod.active()
    if not scope_mod.method_allowed(sc, "GET"):
        raise scope_mod.MethodNotAllowed("GET")
    tls, host, port, path = _target(url)
    ip = _pin(url, sc)
    t0 = time.monotonic()
    sock = _connect(tls, host, port, timeout, ip)
    try:
        sock.sendall(_request("GET", path, host, None, b""))
        _read(sock, time.monotonic() + timeout)
    finally:
        sock.close()
    return round(time.monotonic() - t0, 4)


class Burst:
    """N pedidos identicos, com a janela fechada no ultimo pedaco de cada um."""

    def __init__(self, url: str, n: int = 8, method: str = "POST", headers: dict | None = None,
                 body: Any = "", timeout: float = 8.0, scope: dict | None = None) -> None:
        self.url = url
        try:
            asked = int(n or 8)
        except (TypeError, ValueError):
            asked = 8
        self.n = min(50, max(2, asked))
        self.method = (method or "POST").upper()
        self.headers = dict(headers or {})
        self.body = body
        self.timeout = float(timeout)
        self.scope = scope

    def request(self) -> dict:
        """O pedido como o Witness o guarda (reexecutavel a mao, com curl)."""
        return {"method": self.method, "url": self.url, "headers": self.headers,
                "body": self.body if isinstance(self.body, str) else ""}

    def fire(self) -> dict:
        """Abre N sockets, manda o pedido em duas partes e fecha a janela em lockstep."""
        sc = self.scope if self.scope is not None else scope_mod.active()
        if not scope_mod.method_allowed(sc, self.method):
            raise scope_mod.MethodNotAllowed(self.method)
        tls, host, port, path = _target(self.url)
        ip = _pin(self.url, sc)
        raw = _request(self.method, path, host, self.headers, self.body)
        head_part, tail = raw[:-len(TAIL)], raw[-len(TAIL):]
        socks: list[socket.socket] = []
        out: dict[str, Any] = {"url": self.url, "n": self.n, "window": None,
                               "sends": [], "responses": [], "errors": []}
        try:
            for _ in range(self.n):
                try:
                    socks.append(_connect(tls, host, port, self.timeout, ip))
                except OSError as e:
                    out["errors"].append("connect: " + repr(e)[:60])
            if len(socks) < 2:
                out["errors"].append("menos de 2 sockets")
                return out
            for sock in socks:                       # a parte que nao fecha o pedido
                sock.sendall(head_part)
            t0 = time.monotonic()                    # <-- a janela comeca aqui
            for sock in socks:
                try:
                    sock.send(tail)
                except OSError as e:
                    out["errors"].append("send: " + repr(e)[:60])
                out["sends"].append(round((time.monotonic() - t0) * 1000, 3))
            out["window"] = round((time.monotonic() - t0) * 1000, 3)   # ms
            deadline = time.monotonic() + self.timeout
            for sock in socks:
                out["responses"].append(_read(sock, deadline))
        finally:
            for sock in socks:
                try:
                    sock.close()
                except OSError:
                    pass
        out["window_ms"] = out["window"]
        out["applied"] = sum(1 for r in out["responses"] if 200 <= int(r["status"] or 0) < 300)
        return out


# --- a prova ---------------------------------------------------------------

def verify_race_lost(expect: dict, resp: dict) -> tuple[bool, str]:
    """O estado lido depois da corrida: o contador subiu MENOS do que os N pedidos.

    `expect = {"n": <valor se todos tivessem aplicado>, "pat": "(\\d+)"}`. O controlo usa
    o mesmo verificador no recurso irmao: se la o valor tambem for menor, o achado cai (o
    alvo perde incrementos sozinho e a corrida nao explica nada).
    """
    try:
        n = int(expect.get("n") or 0)
    except (TypeError, ValueError):
        return False, "expect.n invalido"
    pat = str(expect.get("pat") or r"(\d+)")
    m = re.search(pat, resp.get("text") or "")
    if not m:
        return False, "sem contador na resposta: " + (resp.get("text") or "")[:60]
    got = int(m.group(1))
    return got < n, "estado=%d pedidos=%d (%s)" % (got, n, "perdeu" if got < n else "aplicou tudo")


# F3: registado aqui para o E4 poder reexecutar um testemunho de corrida sem depender da
# ordem de importacao das etapas. `profanus/__init__.py` importa este modulo por isso.
witness.VERIFIERS["race_lost"] = verify_race_lost
