"""O laboratorio do F3: uma app em que o XSS so existe DEPOIS do JavaScript correr.

O servidor manda sempre a mesma pagina. O que muda e o que o JS faz com o `location`:

  /dom      location.hash -> decodeURIComponent -> innerHTML   (o DOM XSS)
  /search   URLSearchParams('q') -> innerHTML                 (fonte na query)
  /safe     location.hash -> decodeURIComponent -> textContent (a mesma fonte, sem sink)
  /hit?t=   o call-back: a prova de que o payload EXECUTOU

Nenhum pedido ao servidor distingue o alvo bom do alvo furado: e por isso que o F1 nao
consegue provar esta classe. A prova e o browser a sair para fora.
"""
from __future__ import annotations

import threading
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from lab import Hit  # o mesmo contador de hits do OAST do F1

PAGE = """<!doctype html><html><head><title>lab3 %s</title></head><body>
<h1>lab3</h1><div id="out">vazio</div>
<script>
%s
</script></body></html>"""

JS_HASH = ("var raw = decodeURIComponent(location.hash.slice(1));\n"
           "document.getElementById('out').innerHTML = raw;")
JS_SEARCH = ("var q = new URLSearchParams(location.search).get('q') || '';\n"
             "document.getElementById('out').innerHTML = q;")
JS_SAFE = ("var raw = decodeURIComponent(location.hash.slice(1));\n"
           "document.getElementById('out').textContent = raw;")


class _Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *a) -> None:      # noqa: D102 — silencio nos testes
        pass

    def _send(self, body: str, status: int = 200, ctype: str = "text/html; charset=utf-8") -> None:
        raw = body.encode()
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self) -> None:               # noqa: N802
        parts = urllib.parse.urlsplit(self.path)
        q = dict(urllib.parse.parse_qsl(parts.query, keep_blank_values=True))
        if parts.path == "/hit":
            self.server.hits.add(q.get("t", ""))
            return self._send("ok", ctype="text/plain")
        if parts.path == "/dom":
            return self._send(PAGE % ("dom", JS_HASH))
        if parts.path == "/search":
            return self._send(PAGE % ("search", JS_SEARCH))
        if parts.path == "/safe":
            return self._send(PAGE % ("safe", JS_SAFE))
        return self._send("<html><body><a href=\"/dom\">dom</a> <a href=\"/search\">search</a>"
                          " <a href=\"/safe\">safe</a></body></html>")


class Lab3:
    """O alvo F3. `base` e o prefixo; `.hits` e o contador que o FakeOast ja sabe ler."""

    def __init__(self) -> None:
        self.hits = Hit()
        self.httpd = ThreadingHTTPServer(("127.0.0.1", 0), _Handler)
        self.httpd.hits = self.hits
        self.port = self.httpd.server_address[1]
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)
        self.thread.start()

    @property
    def base(self) -> str:
        return "http://127.0.0.1:%d" % self.port

    def url(self, path: str, **params) -> str:
        q = urllib.parse.urlencode(params)
        return self.base + path + (("?" + q) if q else "")

    def close(self) -> None:
        self.httpd.shutdown()
        self.httpd.server_close()
