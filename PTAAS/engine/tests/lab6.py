"""O laboratorio do F5: uma falha de LOGICA que a matriz de classes nao ve.

O E3 ataca parametros de GET que o crawl encontrou. Aqui a falha nao esta num parametro:
está no ENCADEAMENTO de dois passos, e so se chega la sabendo o que o passo 1 devolveu.

  GET  /quote?item=curso      -> {"token":"<hex>","unit":10}
  POST /pay  token=..&qty=N   -> {"charged":10*N,"balance":..}   (a falha: aceita N negativo)
  POST /safe/pay              -> recusa N<=0 com 400
  GET  /balance               -> {"balance":N}

O token e reutilizavel de proposito: um testemunho tem de reexecutar (2 amostras), e um
token de uso unico faria o replay falhar por desenho e nao por o achado ser falso.
"""
from __future__ import annotations

import json
import secrets
import threading
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

UNIT = 10


def _j(obj) -> str:
    return json.dumps(obj, separators=(",", ":"))


class _Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *a) -> None:              # noqa: D102
        pass

    def _send(self, body: str, status: int = 200, ctype: str = "application/json") -> None:
        raw = body.encode()
        self.send_response(status)
        self.send_header("Content-Type", ctype + "; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self) -> None:                       # noqa: N802
        parts = urllib.parse.urlsplit(self.path)
        q = dict(urllib.parse.parse_qsl(parts.query, keep_blank_values=True))
        if parts.path == "/quote":
            token = secrets.token_hex(6)
            self.server.tokens.add(token)
            return self._send(_j({"token": token, "unit": UNIT, "item": q.get("item", "")}))
        if parts.path == "/balance":
            return self._send(_j({"balance": self.server.balance}))
        if parts.path == "/fail":
            return self._send(_j({"token": "t", "unit": UNIT}))
        if parts.path == "/pay":
            # GET nesta rota e so para o portao `reproduces` (que faz GET): resposta estavel.
            return self._send(_j({"hint": "POST com token e qty"}), 405)
        return self._send(_j({"ok": True}))

    def do_POST(self) -> None:                      # noqa: N802
        parts = urllib.parse.urlsplit(self.path)
        n = int(self.headers.get("Content-Length") or 0)
        body = dict(urllib.parse.parse_qsl(self.rfile.read(n).decode() if n else "",
                                           keep_blank_values=True))
        if parts.path in ("/pay", "/safe/pay"):
            token = str(body.get("token") or "")
            if token not in self.server.tokens:
                return self._send(_j({"error": "token"}), 400)
            try:
                qty = int(str(body.get("qty") or "0"))
            except ValueError:
                return self._send(_j({"error": "qty"}), 400)
            if parts.path == "/safe/pay" and qty <= 0:
                return self._send(_j({"error": "qty tem de ser positiva"}), 400)
            charged = UNIT * qty
            self.server.balance += charged
            return self._send(_j({"charged": charged, "balance": self.server.balance}))
        return self._send(_j({"ok": True}))


class Lab6:
    """O alvo. `balance` e o estado que se pode ler (a prova de um efeito)."""

    def __init__(self) -> None:
        self.httpd = ThreadingHTTPServer(("127.0.0.1", 0), _Handler)
        self.httpd.tokens = set()
        self.httpd.balance = 100
        self.port = self.httpd.server_address[1]
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)
        self.thread.start()

    @property
    def base(self) -> str:
        return "http://127.0.0.1:%d" % self.port

    @property
    def host(self) -> str:
        return "127.0.0.1:%d" % self.port

    def close(self) -> None:
        self.httpd.shutdown()
        self.httpd.server_close()
