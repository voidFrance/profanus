"""Um alvo de laboratorio em processo: cada rota simula (ou nao) uma falha.

E o banco de ensaio do F1: as sondas batem aqui com urllib a serio, e o que se mede e a
sonda, nao um duplo. `/bom` e o controlo global — tudo o que o motor reportar contra ele
e um falso positivo.
"""
from __future__ import annotations

import threading
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HTML = "<html><body><p>ok</p></body></html>"


class Hit:
    def __init__(self) -> None:
        self.tokens: list[str] = []
        self.lock = threading.Lock()

    def add(self, token: str) -> None:
        with self.lock:
            self.tokens.append(token)

    def count(self, token: str) -> int:
        with self.lock:
            return sum(1 for t in self.tokens if token in t)


class _Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *a) -> None:      # silencio nos testes
        pass

    def _send(self, body: str, status: int = 200, headers: dict | None = None) -> None:
        raw = body.encode()
        self.send_response(status)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self) -> None:                # noqa: N802
        parts = urllib.parse.urlsplit(self.path)
        q = dict(urllib.parse.parse_qsl(parts.query, keep_blank_values=True))
        raw_query = parts.query
        path = parts.path
        if path == "/hit":                       # o call-back do SSRF/CMDi
            self.server.hits.add(q.get("t", ""))
            return self._send("hit")
        if path == "/bom":
            return self._send(HTML)
        if path == "/xss":
            return self._send("<html><body><div>" + q.get("q", "") + "</div></body></html>")
        if path == "/xss-escapado":
            v = q.get("q", "").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")
            return self._send("<html><body><div>" + v + "</div></body></html>")
        if path == "/sqli":
            v = q.get("id", "")
            if "'" in v or '"' in v:
                return self._send("You have an error in your SQL syntax; near '\"'", 500)
            return self._send(HTML)
        if path == "/sqli-bool":
            # avalia tautologias nao-quotadas: 1=1 e 2=2 sao verdadeiros, 1=2 e falso
            import re as _re
            v = q.get("id", "")
            m = _re.search(r"(\d+)\s*=\s*(\d+)", v)
            true_case = (not v) or (bool(m) and m.group(1) == m.group(2))
            body = HTML if true_case else HTML + ("<!-- sem linhas -->" * 40)
            return self._send(body)
        if path == "/ssti":
            v = q.get("name", "")
            v = v.replace("{{7*7}}", "49").replace("${7*7}", "49").replace("{{7*'7'}}", "7777777")
            return self._send("<html><body>Ola " + v + "</body></html>")
        if path == "/lfi":
            v = q.get("file", "")
            if "etc/passwd" in v or v == "/etc/passwd":
                return self._send("root:x:0:0:root:/root:/bin/bash\n")
            return self._send("<html><body>nao encontrado</body></html>", 404)
        if path == "/crlf":
            if "%0d%0a" in raw_query.lower():
                name, _, value = raw_query.partition("%0d%0aProfanus-Test:")
                return self._send(HTML, headers={"Profanus-Test":
                                                 urllib.parse.unquote(value.split("&")[0])})
            return self._send(HTML)
        if path == "/ssrf":
            target = q.get("url", "")
            if target.startswith("http://127.0.0.1"):
                try:
                    urllib.request.urlopen(target, timeout=3).read()
                except Exception:                    # noqa: BLE001
                    pass
            return self._send(HTML)
        if path == "/cmdi":
            v = q.get("cmd", "")
            if "http://" in v:
                target = v[v.index("http://"):].split(";")[0].split(" ")[0].rstrip(")'\"")
                try:
                    urllib.request.urlopen(target, timeout=3).read()
                except Exception:                    # noqa: BLE001
                    pass
            return self._send(HTML)
        return self._send("<html><body>raiz</body></html>")


class Lab:
    """Servidor local com as rotas acima; `base` e o prefixo das URLs."""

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


class FakeOast:
    """O OAST do laboratorio: o 'url' aponta para o proprio lab, que registra o hit."""

    def __init__(self, lab: Lab) -> None:
        self.lab = lab
        self.domain = "oast.test"

    def alive(self) -> bool:
        return True

    def token(self) -> str:
        import secrets
        return "pf" + secrets.token_hex(5)

    def url(self, token: str, scheme: str = "http", path: str = "/profanus") -> str:
        return self.lab.base + "/hit?t=" + token

    def host(self, token: str) -> str:
        return token + ".oast.test"

    def count(self, token: str) -> int:
        return self.lab.hits.count(token)

    def hits(self, token: str = "") -> list[dict]:
        return [{"full-id": t, "remote-address": "127.0.0.1", "protocol": "http"}
                for t in self.lab.hits.tokens if not token or token in t]

    def wait_for(self, token: str, want: int = 1, seconds: float | None = None) -> list[dict]:
        import time
        limit = time.monotonic() + (seconds or 5)
        hits = self.hits(token)
        while len(hits) < want and time.monotonic() < limit:
            time.sleep(0.05)
            hits = self.hits(token)
        return hits

    def callbacks(self) -> list[dict]:
        return self.hits()

    def refresh(self) -> None:
        return None
