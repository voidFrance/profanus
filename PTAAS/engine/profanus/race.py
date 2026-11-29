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

from . import witness

UA = "Profanus-race/1.0"
TAIL = "\r\n"            # o pedaco que fica para o fim: fecha a linha final do pedido


def _target(url: str) -> tuple[bool, str, int, str]:
    p = urllib.parse.urlsplit(url)
    tls = (p.scheme or "http").lower() == "https"
    host = p.hostname or ""
    port = p.port or (443 if tls else 80)
    path = (p.path or "/") + (("?" + p.query) if p.query else "")
    return tls, host, int(port), path


def _request(method: str, path: str, host: str, headers: dict | None, body: Any) -> bytes:
    data = body.encode("utf-8") if isinstance(body, str) else (body or b"")
    head = ["%s %s HTTP/1.1" % ((method or "POST").upper(), path),
            "Host: " + host, "User-Agent: " + UA,
            "Accept: */*", "Connection: keep-alive"]
    for k, v in (headers or {}).items():
        head.append("%s: %s" % (k, v))
    if data:
        head.append("Content-Length: %d" % len(data))
    return ("\r\n".join(head) + "\r\n\r\n").encode() + data


def _read(sock: socket.socket, deadline: float) -> dict:
    """Le uma resposta HTTP/1.1 com Content-Length, ate ao prazo. Nunca rebenta."""
    buf = b""
    try:
        while b"\r\n\r\n" not in buf and time.monotonic() < deadline:
            chunk = sock.recv(65536)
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
                    clen = int(value.strip() or 0)
                except ValueError:
                    clen = 0
        while len(rest) < clen and time.monotonic() < deadline:
            chunk = sock.recv(65536)
            if not chunk:
                break
            rest += chunk
    except (OSError, ssl.SSLError):
        pass
    text = rest[:4000].decode("utf-8", "replace")
    return {"status": status, "len": len(rest),
            "sha": hashlib.sha256(rest).hexdigest()[:16], "text": text}


def _connect(tls: bool, host: str, port: int, timeout: float) -> socket.socket:
    sock = socket.create_connection((host, port), timeout=timeout)
    sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
    if tls:
        ctx = ssl.create_default_context()
        sock = ctx.wrap_socket(sock, server_hostname=host)
    return sock


def rtt(url: str, timeout: float = 8.0) -> float:
    """O tempo de ida-e-volta de UM pedido simples: a escala contra a qual a janela se mede."""
    tls, host, port, path = _target(url)
    t0 = time.monotonic()
    sock = _connect(tls, host, port, timeout)
    try:
        sock.sendall(_request("GET", path, host, None, b""))
        _read(sock, time.monotonic() + timeout)
    finally:
        sock.close()
    return round(time.monotonic() - t0, 4)


class Burst:
    """N pedidos identicos, com a janela fechada no ultimo pedaco de cada um."""

    def __init__(self, url: str, n: int = 8, method: str = "POST", headers: dict | None = None,
                 body: Any = "", timeout: float = 8.0) -> None:
        self.url = url
        self.n = max(2, int(n or 8))
        self.method = (method or "POST").upper()
        self.headers = dict(headers or {})
        self.body = body
        self.timeout = float(timeout)

    def request(self) -> dict:
        """O pedido como o Witness o guarda (reexecutavel a mao, com curl)."""
        return {"method": self.method, "url": self.url, "headers": self.headers,
                "body": self.body if isinstance(self.body, str) else ""}

    def fire(self) -> dict:
        """Abre N sockets, manda o pedido em duas partes e fecha a janela em lockstep."""
        tls, host, port, path = _target(self.url)
        raw = _request(self.method, path, host, self.headers, self.body)
        head_part, tail = raw[:-len(TAIL)], raw[-len(TAIL):]
        socks: list[socket.socket] = []
        out: dict[str, Any] = {"url": self.url, "n": self.n, "window": None,
                               "sends": [], "responses": [], "errors": []}
        try:
            for _ in range(self.n):
                try:
                    socks.append(_connect(tls, host, port, self.timeout))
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
