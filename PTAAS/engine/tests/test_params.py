"""params.py: a descoberta de parametros so acredita no que repete."""
from __future__ import annotations

import threading
import unittest
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from profanus import params

HTML = "<html><body><p>ok</p></body></html>"


class _H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *a) -> None:      # noqa: D102
        pass

    def _send(self, body: str, status: int = 200) -> None:
        raw = body.encode()
        self.send_response(status)
        self.send_header("Content-Type", "text/html")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self) -> None:                # noqa: N802
        parts = urllib.parse.urlsplit(self.path)
        q = dict(urllib.parse.parse_qsl(parts.query, keep_blank_values=True))
        if parts.path == "/espelho":         # reflecte o valor: o sinal mais forte
            return self._send("<html><body><div>" + q.get("q", "") + "</div></body></html>")
        if parts.path == "/plano":           # ignora a query toda
            return self._send(HTML)
        if parts.path == "/status":          # o parametro muda o STATUS (404)
            if "page" in q:
                return self._send("nada", 404)
            return self._send(HTML)
        if parts.path == "/deriva":          # muda de tamanho sozinho, a cada pedido
            import random
            return self._send(HTML + ("<!--" + "x" * random.randint(0, 400) + "-->") * 1)
        return self._send(HTML)


class Lab:
    def __init__(self) -> None:
        self.httpd = ThreadingHTTPServer(("127.0.0.1", 0), _H)
        self.port = self.httpd.server_address[1]
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)
        self.thread.start()

    def url(self, path: str) -> str:
        return "http://127.0.0.1:%d%s" % (self.port, path)

    def close(self) -> None:
        self.httpd.shutdown()
        self.httpd.server_close()


def fetch(url: str) -> tuple[int, str]:
    try:
        with urllib.request.urlopen(url, timeout=5) as r:
            return r.status, r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")


class ParamsTests(unittest.TestCase):
    lab: Lab

    @classmethod
    def setUpClass(cls) -> None:
        cls.lab = Lab()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.lab.close()

    def test_o_parametro_reflectido_e_encontrado(self) -> None:
        names, detail = params.discover(self.lab.url("/espelho"), fetch,
                                        names=("q", "zzz", "page"))
        self.assertEqual(names, ["q"])
        self.assertIn("q", detail["candidates"])
        self.assertLessEqual(detail["requests"], 2 + 3 + 1)

    def test_a_pagina_que_ignora_a_query_nao_da_nomes(self) -> None:
        names, detail = params.discover(self.lab.url("/plano"), fetch,
                                        names=("q", "id", "page"))
        self.assertEqual(names, [])
        self.assertEqual(detail["candidates"], [])

    def test_o_parametro_que_muda_o_status_e_encontrado(self) -> None:
        names, _ = params.discover(self.lab.url("/status"), fetch, names=("q", "page"))
        self.assertEqual(names, ["page"])

    def test_a_pagina_que_deriva_nao_acusa_todos_os_nomes(self) -> None:
        names, detail = params.discover(self.lab.url("/deriva"), fetch,
                                        names=("q", "id", "page", "url"))
        self.assertEqual(names, [], detail["candidates"])
        self.assertGreater(detail["base"]["drift"], 0)

    def test_o_prazo_corta_e_a_cobertura_diz_quanto(self) -> None:
        names, detail = params.discover(self.lab.url("/espelho"), fetch,
                                        names=("q", "id", "page"), deadline=1.0,
                                        clock=lambda: 2.0)
        self.assertEqual(names, [])
        self.assertEqual(detail["cut"], 3)

    def test_targets_so_no_deep_e_so_sem_parametros(self) -> None:
        class Obs:
            def __init__(self, url, status=200, p=None):
                self.data = {"url": url, "status": status, "params": p or []}
        eps = [Obs("https://a.test/x"), Obs("https://a.test/y?q=1", 200, ["q"]),
               Obs("https://a.test/morto", 404), Obs("https://a.test/z")]
        self.assertEqual(params.targets(eps, "deep"), ["https://a.test/x", "https://a.test/z"])
        self.assertEqual(params.targets(eps, "standard"), [])


if __name__ == "__main__":
    unittest.main(verbosity=2)
