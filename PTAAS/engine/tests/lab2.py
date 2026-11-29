"""O laboratorio do F2: uma app com duas contas, papeis, e uma falha por classe.

O F1 tinha o `/bom` como controlo global (tudo o que o motor reportar contra ele e falso
positivo). O F2 precisa do mesmo, e mais: `hardened=True` devolve a MESMA app corrigida —
com IDOR fechado, papel verificado, CSRF exigido, SameSite=Strict, 429 no login e o Host
respeitado. Se as sondas de acesso mordem no lab normal e se calam no endurecido, elas
medem o alvo e nao a si proprias.

As falhas, uma por classe:
  IDOR        GET /api/users/{id} devolve qualquer id a qualquer sessao
  BFLA        GET /admin/stats      exige sessao mas nao exige papel
  bypass403   GET /admin/users      exige papel, mas honra X-Original-URL
  JWT         GET /admin/users      aceita Bearer com role=admin sem verificar assinatura
  CSRF        POST /api/profile     sem token, SameSite=None, aceita qualquer Origin
  massassign  POST /api/profile     aceita o campo role
  reset       POST /forgot          constroi o link com o Host do pedido
  graphql     POST /graphql         introspeccao aberta
  ratelimit   POST /login           vinte tentativas, nenhum 429
  enum        POST /login           'user not found' vs 'invalid password'
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
import threading
import time
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

USERS = {
    "alice": {"id": "1", "pw": "pw-alice", "role": "user"},
    "bob": {"id": "2", "pw": "pw-bob", "role": "user"},
    "admin": {"id": "9", "pw": "pw-admin", "role": "admin"},
}
ADMIN_MARKER = "All users (3)"
SECRET_NORMAL = "secret"                       # fraco de proposito: cai na wordlist
SECRET_HARD = "a8f3c1d9e7b06f4a2c5d8e1b9f7a3c6d5e2b8f4a"


def _b64(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def _jwt(payload: dict, secret: str) -> str:
    head = _b64(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode())
    body = _b64(json.dumps(payload, separators=(",", ":")).encode())
    sig = hmac.new(secret.encode(), (head + "." + body).encode(), hashlib.sha256).digest()
    return head + "." + body + "." + _b64(sig)


def _unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


class _Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *a) -> None:          # noqa: D102
        pass

    # --- utilidades -------------------------------------------------------
    def _send(self, body: str, status: int = 200, headers: dict | None = None) -> None:
        raw = body.encode()
        self.send_response(status)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(raw)

    def _json(self, obj, status: int = 200) -> None:
        self._send(json.dumps(obj), status, {"Content-Type": "application/json"})

    def _body(self) -> str:
        n = int(self.headers.get("Content-Length") or 0)
        return self.rfile.read(n).decode("utf-8", "replace") if n else ""

    def _sess(self) -> str:
        raw = self.headers.get("Cookie") or ""
        for part in raw.split(";"):
            name, _, value = part.strip().partition("=")
            if name == "sid" and value in self.server.sessions:
                return self.server.sessions[value]
        return ""

    def _bearer_role(self) -> str:
        """O papel que o Bearer diz ter. O lab normal nao verifica a assinatura (a falha)."""
        raw = self.headers.get("Authorization") or ""
        if not raw.lower().startswith("bearer "):
            return ""
        token = raw.split(" ", 1)[1].strip()
        parts = token.split(".")
        if len(parts) != 3:
            return ""
        if self.server.hardened:
            want = hmac.new(SECRET_HARD.encode(), (parts[0] + "." + parts[1]).encode(),
                            hashlib.sha256).digest()
            try:
                got = _unb64(parts[2])
            except Exception:                       # noqa: BLE001
                return ""
            if not hmac.compare_digest(want, got):
                return ""
        try:
            payload = json.loads(_unb64(parts[1]))
        except Exception:                           # noqa: BLE001
            return ""
        if self.server.hardened and int(payload.get("exp") or 0) < time.time():
            return ""
        return str(payload.get("role") or "")

    # --- GET --------------------------------------------------------------
    def do_GET(self) -> None:                   # noqa: N802
        path = urllib.parse.urlsplit(self.path).path
        user = self._sess()
        if path == "/api/me":
            if not user:
                return self._json({"error": "unauthorized"}, 401)
            u = USERS[user]
            return self._json({"id": u["id"], "email": "%s@lab.test" % user,
                               "role": self.server.roles.get(user, u["role"])})
        if path.startswith("/api/users/"):
            want = path.rsplit("/", 1)[-1]
            if not user:
                return self._json({"error": "unauthorized"}, 401)
            if self.server.hardened and USERS[user]["id"] != want:
                return self._json({"error": "forbidden"}, 403)
            hit = next((n for n, u in USERS.items() if u["id"] == want), "")
            if not hit:
                return self._json({"error": "not found"}, 404)
            return self._json({"id": want, "email": "%s@lab.test" % hit,
                               "role": USERS[hit]["role"]})
        if path == "/admin/users":
            bearer = self._bearer_role()
            role = self.server.roles.get(user, "") if user else ""
            if role != "admin" and bearer != "admin":
                # o lab normal aceita o cabecalho de reescrita (o proxy nao valida);
                # o curado ignora-o.
                if self.server.hardened or not (self.headers.get("X-Original-URL")
                                               or self.headers.get("X-Rewrite-URL")):
                    return self._send("forbidden", 403)
            if not user and not bearer:
                return self._send("unauthorized", 401)
            return self._send("<h1>%s</h1><ul><li>alice</li><li>bob</li><li>admin</li></ul>"
                              % ADMIN_MARKER)
        if path == "/admin/stats":
            if not user and not self._bearer_role():
                return self._send("unauthorized", 401)
            role = self.server.roles.get(user, USERS.get(user, {}).get("role", ""))
            if self.server.hardened and role != "admin" and self._bearer_role() != "admin":
                return self._send("forbidden", 403)
            return self._send("<h1>%s</h1><p>stats</p>" % ADMIN_MARKER)
        return self._send("<html><body>raiz</body></html>")

    # --- POST -------------------------------------------------------------
    def do_POST(self) -> None:                  # noqa: N802
        path = urllib.parse.urlsplit(self.path).path
        raw = self._body()
        form = dict(urllib.parse.parse_qsl(raw, keep_blank_values=True))
        if path == "/login":
            name = form.get("username", "")
            pw = form.get("password", "")
            self.server.attempts = self.server.attempts + 1
            if self.server.hardened and self.server.attempts > 10:
                return self._send("too many attempts", 429)
            user = USERS.get(name)
            if user is None:
                if self.server.hardened:
                    return self._send("invalid credentials", 401)
                return self._send("user not found")
            if user["pw"] != pw:
                if self.server.hardened:
                    return self._send("invalid credentials", 401)
                return self._send("invalid password")
            sid = secrets.token_hex(8)
            self.server.sessions[sid] = name
            samesite = "Strict" if self.server.hardened else "None"
            return self._send("welcome " + name,
                              headers={"Set-Cookie": "sid=%s; Path=/; SameSite=%s" % (sid, samesite)})
        if path == "/api/login":
            name = form.get("username", "bob")
            user = USERS.get(name) or USERS["bob"]
            token = _jwt({"sub": name, "role": user["role"], "exp": 4102444800},
                         SECRET_HARD if self.server.hardened else SECRET_NORMAL)
            return self._json({"token": token})
        if path == "/api/profile":
            user = self._sess()
            if not user:
                return self._json({"error": "unauthorized"}, 401)
            if self.server.hardened and form.get("csrf") != self.server.csrf.get(user):
                return self._json({"error": "csrf"}, 403)
            if "nickname" in form:
                self.server.nick[user] = form["nickname"]
            if "role" in form and not self.server.hardened:
                self.server.roles[user] = form["role"]      # a falha: campo privilegiado aceite
            return self._json({"id": USERS[user]["id"], "nickname": self.server.nick.get(user, ""),
                               "role": self.server.roles.get(user, USERS[user]["role"])})
        if path == "/forgot":
            email = form.get("email", "")
            host = "lab.local" if self.server.hardened else (self.headers.get("Host") or "lab.local")
            return self._send("<p>link enviado: <a href=\"https://%s/reset?t=%s\">reset</a></p>"
                              % (host, secrets.token_hex(4)))
        if path == "/graphql":
            try:
                query = str(json.loads(raw or "{}").get("query") or "")
            except ValueError:
                query = ""
            if "__schema" in query and not self.server.hardened:
                return self._json({"data": {"__schema": {"queryType": {"name": "Query"}}}})
            return self._json({"errors": [{"message": "unknown field"}]})
        return self._send("<html><body>raiz</body></html>", 404)


class Lab2:
    """A app de duas contas. `hardened=True` e a mesma app curada (o controlo global)."""

    def __init__(self, hardened: bool = False) -> None:
        self.httpd = ThreadingHTTPServer(("127.0.0.1", 0), _Handler)
        self.httpd.hardened = hardened
        self.httpd.sessions = {}
        self.httpd.roles = {}
        self.httpd.nick = {}
        self.httpd.csrf = {name: secrets.token_hex(8) for name in USERS}
        self.httpd.attempts = 0
        self.port = self.httpd.server_address[1]
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)
        self.thread.start()

    @property
    def base(self) -> str:
        return "http://127.0.0.1:%d" % self.port

    def spec(self) -> dict:
        """O intake que o operador escreveria — so que com a base e as passwords do lab."""
        return {
            "base": self.base,
            "accounts": [
                {"name": "alice", "role": "user", "id": "1",
                 "login": {"method": "POST", "url": "{base}/login",
                           "body": "username=alice&password=pw-alice",
                           "headers": {"Content-Type": "application/x-www-form-urlencoded"}},
                 "capture": "cookie",
                 "marker": {"url": "{base}/api/me", "regex": r"alice@lab\.test"}},
                {"name": "bob", "role": "user", "id": "2",
                 "login": {"method": "POST", "url": "{base}/login",
                           "body": "username=bob&password=pw-bob",
                           "headers": {"Content-Type": "application/x-www-form-urlencoded"}},
                 "capture": "cookie",
                 "marker": {"url": "{base}/api/me", "regex": r"bob@lab\.test"}},
                {"name": "admin", "role": "admin", "login": {
                    "method": "POST", "url": "{base}/login",
                    "body": "username=admin&password=pw-admin",
                    "headers": {"Content-Type": "application/x-www-form-urlencoded"}},
                 "capture": "cookie",
                 "marker": {"url": "{base}/api/me", "regex": r"admin@lab\.test"}},
                {"name": "bob-api", "role": "api", "login": {
                    "method": "POST", "url": "{base}/api/login",
                    "body": "username=bob",
                    "headers": {"Content-Type": "application/x-www-form-urlencoded"}},
                 "capture": "json:token"},
            ],
            "admin_marker": ADMIN_MARKER,
            "surface": {
                "idor": ["{base}/api/users/{id}"],
                "admin": ["{base}/admin/users", "{base}/admin/stats"],
                "graphql": ["{base}/graphql"],
                "reset": ["{base}/forgot"],
                "login": ["{base}/login"],
                "post": [{"url": "{base}/api/profile", "body": "nickname=zqx",
                          "fields": {"role": "{zqx}"}}],
            },
        }

    def close(self) -> None:
        self.httpd.shutdown()
        self.httpd.server_close()
