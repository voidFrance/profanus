"""O laboratorio da corrida: um contador que perde incrementos e um que nao perde.

`/hit` le, dorme e escreve sem lock (a falha); `/hit-safe` faz o mesmo dentro de um lock.
A janela de 250 ms e proposital: e maior do que a janela do single-packet por tres ordens de
grandeza, portanto o resultado e deterministico — o que se mede aqui e a sonda, nao a sorte.
"""
from __future__ import annotations

import threading
import time
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

WINDOW = 0.25          # a janela entre ler e escrever, em segundos


class _Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *a) -> None:                 # noqa: D102
        pass

    def _send(self, body: str, status: int = 200) -> None:
        raw = body.encode()
        self.send_response(status)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _q(self) -> tuple[str, dict]:
        p = urllib.parse.urlsplit(self.path)
        return p.path, dict(urllib.parse.parse_qsl(p.query, keep_blank_values=True))

    def _counter(self, q: dict) -> dict:
        return self.server.counters.setdefault(q.get("run") or "default", {"hit": 0, "safe": 0})

    def do_GET(self) -> None:                          # noqa: N802
        path, q = self._q()
        if path == "/state":
            return self._send(str(self._counter(q).get(q.get("of") or "hit", 0)))
        if path == "/reset":
            self.server.counters[q.get("run") or "default"] = {"hit": 0, "safe": 0}
            return self._send("ok")
        return self._send("raiz")

    def do_POST(self) -> None:                         # noqa: N802
        path, q = self._q()
        n = int(self.headers.get("Content-Length") or 0)
        if n:
            self.rfile.read(n)
        box = self._counter(q)
        if path == "/hit":
            cur = box["hit"]                            # le
            time.sleep(WINDOW)                          # a janela (sem lock: a falha)
            box["hit"] = cur + 1                        # escreve o que leu
            return self._send("hit=%d" % (cur + 1))
        if path == "/hit-safe":
            with self.server.lock:
                cur = box["safe"]
                time.sleep(WINDOW)
                box["safe"] = cur + 1
            return self._send("safe=%d" % (cur + 1))
        return self._send("raiz", 404)


class _Server(ThreadingHTTPServer):
    daemon_threads = True
    request_queue_size = 64


class Lab4:
    """Servidor local com o contador racy e o seguro."""

    def __init__(self) -> None:
        self.httpd = _Server(("127.0.0.1", 0), _Handler)
        self.httpd.counters = {}
        self.httpd.lock = threading.Lock()
        self.port = self.httpd.server_address[1]
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)
        self.thread.start()

    @property
    def base(self) -> str:
        return "http://127.0.0.1:%d" % self.port

    def url(self, path: str, **params) -> str:
        q = urllib.parse.urlencode(params)
        return self.base + path + (("?" + q) if q else "")

    def spec(self, token: str = "t1", n: int = 8) -> dict:
        """O intake que o operador escreveria para a classe `race`."""
        return {"base": self.base,
                "surface": {"race": [{
                    "url": "{base}/hit?run=" + token, "method": "POST",
                    "state": "{base}/state?run=" + token + "&of=hit",
                    "safe": "{base}/hit-safe?run=" + token,
                    "safe_state": "{base}/state?run=" + token + "&of=safe",
                    "reset": "{base}/reset?run=" + token,
                    "n": n, "pat": "(\\d+)"}]}}

    def close(self) -> None:
        self.httpd.shutdown()
        self.httpd.server_close()
