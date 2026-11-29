"""O laboratorio do SPA: uma app em que o HTML nao tem nada e o JS tem tudo.

`/` e um `<div id="root">` — as ligacoes e os dados so aparecem depois de o JS correr, que
e o que o katana nao ve. `/login` le as credenciais do `#fragmento`, faz o POST por `fetch`
e so entao mostra o marcador: um `curl` ao /login nunca o ve.
"""
from __future__ import annotations

import json
import threading
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from profanus import login as login_mod

SECRET = "JBSWY3DPEHPK3PXP"          # base32 de teste (o mesmo do lab, nao e segredo)
USER, PW, MARKER = "alice", "pw-alice", "alice@lab5.test"

INDEX = """<!doctype html><html><body><div id="root">a carregar</div>
<script src="/bundle.js"></script>
<script>
fetch('/api/me').then(r=>r.json()).then(d=>{
  document.getElementById('root').innerHTML =
    '<p>' + d.email + '</p>' +
    '<a href="/app/relatorios">relatorios</a>' +
    '<a href="/app/faturas?page=2">faturas</a>' +
    '<a href="https://fora.example/x">fora</a>';
});
</script></body></html>"""

BUNDLE = """
function carrega(){
  fetch("/api/items?page=1");
  axios.get('/api/users/1');
  $.get("/rest/legacy");
  const url = "/static/logo.png";
}
"""

LOGIN = """<!doctype html><html><body><div id="app">formulario</div>
<script>
const q = new URLSearchParams(location.hash.slice(1));
if (q.get('u')) {
  fetch('/auth', {method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({u:q.get('u'), p:q.get('p'), t:q.get('t')})})
   .then(r=>r.json()).then(d=>{
     document.getElementById('app').innerHTML = d.ok
       ? '<h1>bem-vindo ' + d.u + '</h1><p>' + d.marker + '</p>'
       : '<p>credenciais invalidas</p>';
   });
}
</script></body></html>"""


class _Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *a) -> None:          # noqa: D102
        pass

    def _send(self, body: str, status: int = 200, ctype: str = "text/html") -> None:
        raw = body.encode()
        self.send_response(status)
        self.send_header("Content-Type", ctype + "; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self) -> None:                   # noqa: N802
        path = urllib.parse.urlsplit(self.path).path
        if path == "/bundle.js":
            return self._send(BUNDLE, ctype="application/javascript")
        if path == "/api/me":
            return self._send(json.dumps({"email": MARKER}), ctype="application/json")
        if path == "/api/items":
            return self._send("[]", ctype="application/json")
        if path == "/login":
            return self._send(LOGIN)
        if path.startswith("/app/"):
            return self._send("<html><body><h1>" + path + "</h1></body></html>")
        return self._send(INDEX)

    def do_POST(self) -> None:                  # noqa: N802
        n = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(n).decode() if n else "{}"
        if urllib.parse.urlsplit(self.path).path != "/auth":
            return self._send("nao", 404)
        try:
            body = json.loads(raw or "{}")
        except ValueError:
            body = {}
        ok = body.get("u") == USER and body.get("p") == PW
        if ok and self.server.require_totp:
            ok = str(body.get("t") or "") == login_mod.totp(SECRET)
        payload = {"ok": ok, "u": body.get("u"), "marker": MARKER if ok else ""}
        return self._send(json.dumps(payload), ctype="application/json")


class Lab5:
    """A SPA de laboratorio; `require_totp=True` exige o segundo fator."""

    def __init__(self, require_totp: bool = True) -> None:
        self.httpd = ThreadingHTTPServer(("127.0.0.1", 0), _Handler)
        self.httpd.require_totp = require_totp
        self.port = self.httpd.server_address[1]
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)
        self.thread.start()

    @property
    def base(self) -> str:
        return "http://127.0.0.1:%d" % self.port

    def close(self) -> None:
        self.httpd.shutdown()
        self.httpd.server_close()
