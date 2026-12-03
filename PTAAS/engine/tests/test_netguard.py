"""A guarda de rede do motor: nada interno passa, e o IP e fixado.

Contexto: o `verify` do app fixa o IP, mas o motor busca dias depois, quando o
DNS do cliente ja mudou. Sem esta guarda, um subdominio do ativo que aponte
para 127.0.0.1 e SSRF a partir do host do worker.
"""
import http.server
import os
import threading
import unittest
from unittest import mock

from profanus import gates, netguard, witness
from profanus.stages import e1_surface


class _Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):  # noqa: N802
        corpo = b"ok-do-servidor-interno"
        self.send_response(200)
        self.send_header("Content-Length", str(len(corpo)))
        self.send_header("X-Interno", "1")
        self.end_headers()
        self.wfile.write(corpo)

    def log_message(self, *a):  # silencio
        pass


class IsPublicTest(unittest.TestCase):
    def test_publicos(self):
        for ip in ("8.8.8.8", "1.1.1.1", "2606:4700::1111", "203.0.114.9"):
            self.assertTrue(netguard.is_public(ip), ip)

    def test_internos(self):
        for ip in ("127.0.0.1", "127.1.2.3", "10.0.0.5", "172.16.4.4", "192.168.1.1",
                   "169.254.169.254", "100.65.243.49", "0.0.0.0", "::1",
                   "::ffff:127.0.0.1", "::ffff:169.254.169.254", "fe80::1", "fc00::1",
                   "198.18.0.1", "192.0.2.10"):
            self.assertFalse(netguard.is_public(ip), ip)

    def test_lixo_nao_e_publico(self):
        for raw in ("", "nao-e-ip", "999.1.1.1", "fe80::1%eth0"):
            self.assertFalse(netguard.is_public(raw), raw)


class OpenPinnedTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), _Handler)
        cls.port = cls.srv.server_address[1]
        cls.t = threading.Thread(target=cls.srv.serve_forever, daemon=True)
        cls.t.start()

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()

    def test_loopback_bloqueado(self):
        with self.assertRaises(netguard.SsrfBlocked):
            netguard.open_pinned("http://127.0.0.1:%d/" % self.port, timeout=5)

    def test_metadata_bloqueado(self):
        with self.assertRaises(netguard.SsrfBlocked):
            netguard.assert_public_url("http://169.254.169.254/latest/meta-data/")

    def test_escotilha_libera_loopback(self):
        with mock.patch.dict(os.environ, {"PROFANUS_ALLOW_PRIVATE": "1"}):
            status, headers, body = netguard.open_pinned(
                "http://127.0.0.1:%d/" % self.port, timeout=5)
        self.assertEqual(status, 200)
        self.assertEqual(body, b"ok-do-servidor-interno")
        self.assertEqual(headers.get("X-Interno"), "1")

    def test_host_privado_com_nome_publico(self):
        """O caso do atacante: nome dentro do escopo, endereco fora dele."""
        with mock.patch.object(netguard, "resolve_public", return_value="127.0.0.1"):
            with mock.patch.object(netguard, "is_public", return_value=True):
                status, _, _ = netguard.open_pinned(
                    "http://x.atacante.com:%d/" % self.port, timeout=5)
        self.assertEqual(status, 200)

    def test_qualquer_endereco_privado_derruba(self):
        infos = [(2, 1, 6, "", ("93.184.216.34", 80)), (2, 1, 6, "", ("10.0.0.9", 80))]
        with mock.patch("socket.getaddrinfo", return_value=infos):
            with self.assertRaises(netguard.SsrfBlocked):
                netguard.resolve_public("misto.example", 80)


class _CookieHandler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):  # noqa: N802
        if self.path.startswith("/redir"):
            self.send_response(302)
            self.send_header("Location", "http://127.0.0.1:1/dentro")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        self.send_response(200)
        self.send_header("Set-Cookie", "sid=abc; Expires=Wed, 21 Oct 2026 07:28:00 GMT; Path=/")
        self.send_header("Set-Cookie", "csrf=xyz; Secure; HttpOnly")
        self.send_header("Content-Length", "2")
        self.end_headers()
        self.wfile.write(b"ok")

    def log_message(self, *a):
        pass


class _Scoped(unittest.TestCase):
    """Servidor em 127.0.0.1 + resolvedor injectado: nenhuma consulta DNS real."""

    @classmethod
    def setUpClass(cls):
        cls.srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), _CookieHandler)
        cls.port = cls.srv.server_address[1]
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()
        cls.srv.server_close()

    def setUp(self):
        self.answers = [["127.0.0.1"]]
        self.calls = []

        def resolver(host, port):
            self.calls.append((host, port))
            return list(self.answers.pop(0) if len(self.answers) > 1 else self.answers[0])

        netguard.set_resolver(resolver)
        self.addCleanup(netguard.set_resolver, None)
        self.addCleanup(netguard.unbind)

    def bind(self, ips=("127.0.0.1",), ports=None):
        netguard.bind("alvo.test", list(ips), ports or [self.port])

    def url(self, path="/"):
        return "http://alvo.test:%d%s" % (self.port, path)


class BoundTest(_Scoped):
    def test_resolvido_e_verificado_conecta(self):
        self.bind()
        status, _, body = netguard.open_pinned(self.url(), timeout=5)
        self.assertEqual((status, body), (200, b"ok"))

    def test_rebinding_publico_depois_privado(self):
        """1a resolucao dentro do verificado, 2a salta para RFC1918: bloqueia."""
        self.bind()
        self.answers = [["127.0.0.1"], ["10.0.0.5"]]
        self.assertEqual(netguard.open_pinned(self.url(), timeout=5)[0], 200)
        with self.assertRaises(netguard.SsrfBlocked) as cm:
            netguard.open_pinned(self.url(), timeout=5)
        self.assertIn("dns_drift", cm.exception.reason)

    def test_rebinding_para_ip_nao_verificado(self):
        """Publico mas nao verificado tambem e drift (nao basta ser publico)."""
        self.bind(ips=["203.0.113.7"])
        self.answers = [["93.184.216.34"]]
        with self.assertRaises(netguard.SsrfBlocked) as cm:
            netguard.open_pinned(self.url(), timeout=5)
        self.assertIn("dns_drift", cm.exception.reason)

    def test_so_a_interseccao_e_usada(self):
        self.bind()
        self.answers = [["93.184.216.34", "127.0.0.1"]]
        self.assertEqual(netguard.open_pinned(self.url(), timeout=5)[0], 200)

    def test_drift_total_interseccao_vazia(self):
        self.bind()
        self.answers = [["198.51.100.9"]]
        with self.assertRaises(netguard.SsrfBlocked) as cm:
            netguard.open_pinned(self.url(), timeout=5)
        self.assertTrue(cm.exception.reason.startswith("dns_drift"))
        self.assertIsInstance(cm.exception, Exception)

    def test_escotilha_ignorada_com_escopo(self):
        self.bind(ips=["203.0.113.7"])
        self.answers = [["127.0.0.1"]]
        with mock.patch.dict(os.environ, {"PROFANUS_ALLOW_PRIVATE": "1"}):
            with self.assertRaises(netguard.SsrfBlocked):
                netguard.open_pinned(self.url(), timeout=5)
            with self.assertRaises(netguard.SsrfBlocked):
                netguard.assert_public_url("http://127.0.0.1:%d/" % self.port)

    def test_porta_fora_do_escopo(self):
        self.bind(ports=[443])
        with self.assertRaises(netguard.SsrfBlocked):
            netguard.open_pinned(self.url(), timeout=5)

    def test_host_fora_do_escopo_mesmo_com_ip_verificado(self):
        """So a interseccao de IP nao basta: o nome tambem tem de ser o do escopo."""
        self.bind()
        with self.assertRaises(netguard.SsrfBlocked) as cm:
            netguard.open_pinned("http://outro.test:%d/" % self.port, timeout=5)
        self.assertIn("host fora do escopo", cm.exception.reason)

    def test_subdominio_do_escopo_conecta(self):
        self.bind()
        status, _, body = netguard.open_pinned(
            "http://www.alvo.test:%d/" % self.port, timeout=5)
        self.assertEqual((status, body), (200, b"ok"))

    def test_sufixo_do_escopo_nao_e_subdominio(self):
        self.bind()
        with self.assertRaises(netguard.SsrfBlocked):
            netguard.open_pinned("http://alvo.test.evil.com:%d/" % self.port, timeout=5)

    def test_ip_literal_nao_substitui_o_host_do_escopo(self):
        self.bind()
        with self.assertRaises(netguard.SsrfBlocked):
            netguard.open_pinned("http://127.0.0.1:%d/" % self.port, timeout=5)

    def test_resolver_default_e_getaddrinfo_e_unbind_limpa(self):
        netguard.set_resolver(None)
        self.assertEqual(netguard._resolve("127.0.0.1", 80), ["127.0.0.1"])
        self.bind()
        self.assertEqual(netguard.bound()["ips"], ("127.0.0.1",))
        netguard.unbind()
        self.assertIsNone(netguard.bound())

    def test_set_cookie_repetido_e_expires_com_virgula(self):
        self.bind()
        _, hdrs, _ = netguard.open_pinned(self.url("/c"), timeout=5)
        raw = hdrs["Set-Cookie"]
        self.assertEqual(len(raw.split("\n")), 2, raw)
        cookies = witness._cookies_of({"set-cookie": raw})
        self.assertEqual(len(cookies), 2, cookies)
        self.assertTrue(cookies[0].startswith("sid=abc; Expires=Wed, 21 Oct 2026"))
        self.assertTrue(cookies[1].startswith("csrf=xyz"))

    def test_http_probe_nao_segue_redirect_e_fixa_o_ip(self):
        self.bind()
        status, _ = gates.http_probe(timeout=5)(self.url("/redir"))
        self.assertEqual(status, 302)
        self.answers = [["10.9.9.9"]]
        self.assertEqual(gates.http_probe(timeout=5)(self.url("/")), (0, ""))
        self.assertEqual(len(self.calls), 2)          # uma resolucao por pedido (sem TOCTOU)

    def test_e1_http_get_passa_pelo_netguard(self):
        self.bind()
        self.assertEqual(e1_surface._http_get(self.url("/"), timeout=5), (200, "ok"))
        self.answers = [["10.9.9.9"]]
        self.assertEqual(e1_surface._http_get(self.url("/"), timeout=5), (0, ""))


class RedirectFollowerTest(unittest.TestCase):
    """O seguidor unico revalida cada salto; open_pinned e substituido por respostas."""

    def setUp(self):
        netguard.bind("alvo.test", ["203.0.113.7"], [80, 443])
        self.addCleanup(netguard.unbind)

    def follow(self, *locations, final=200):
        seq = [(302, {"Location": loc}, b"") for loc in locations] + [(final, {}, b"fim")]
        with mock.patch.object(netguard, "open_pinned", side_effect=seq) as op:
            out = netguard.fetch_following("https://alvo.test/a", timeout=5)
        return out, op

    def test_salto_valido_mesmo_host_relativo_e_subdominio(self):
        (status, _, body, final), op = self.follow("/b", "https://www.alvo.test/c")
        self.assertEqual((status, body, final), (200, b"fim", "https://www.alvo.test/c"))
        self.assertEqual(op.call_count, 3)

    def test_rejeita_ip_mesmo_verificado(self):
        """Redirect para o IP verificado troca o vhost: nao e o host do escopo."""
        for loc in ("http://203.0.113.7/c", "https://203.0.113.7/"):
            with self.assertRaises(netguard.SsrfBlocked, msg=loc):
                self.follow(loc)

    def test_rejeita_subdominio_falso(self):
        with self.assertRaises(netguard.SsrfBlocked):
            self.follow("https://alvo.test.evil.com/x")

    def test_rejeita_esquema(self):
        for loc in ("ftp://alvo.test/x", "file:///etc/passwd", "gopher://alvo.test/"):
            with self.assertRaises(netguard.SsrfBlocked, msg=loc):
                self.follow(loc)

    def test_rejeita_porta(self):
        with self.assertRaises(netguard.SsrfBlocked):
            self.follow("http://alvo.test:8080/x")

    def test_rejeita_host_de_fora(self):
        with self.assertRaises(netguard.SsrfBlocked):
            self.follow("https://outro.example/x")

    def test_rejeita_ip_nao_verificado(self):
        for loc in ("http://169.254.169.254/", "http://127.0.0.1/", "http://93.184.216.34/"):
            with self.assertRaises(netguard.SsrfBlocked, msg=loc):
                self.follow(loc)

    def test_no_maximo_3_saltos(self):
        self.follow("/1", "/2", "/3")                 # 3 saltos: passa
        with self.assertRaises(netguard.SsrfBlocked) as cm:
            self.follow("/1", "/2", "/3", "/4")
        self.assertIn("saltos", cm.exception.reason)

    def test_authorization_nao_atravessa_para_outro_host(self):
        seq = [(302, {"Location": "https://www.alvo.test/x"}, b""), (200, {}, b"")]
        with mock.patch.object(netguard, "open_pinned", side_effect=seq) as op:
            netguard.fetch_following("https://alvo.test/a", headers={"Authorization": "t"})
        self.assertNotIn("Authorization", op.call_args_list[1].kwargs["headers"])


if __name__ == "__main__":
    unittest.main()
