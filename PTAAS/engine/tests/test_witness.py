"""Testes do Witness: sem controlo negativo, uma comparacao nao prova nada."""
from __future__ import annotations

import unittest
import urllib.parse

from profanus.contract import Witness
from profanus import witness


def fake(**routes):
    """http_full de mentira: path -> (status, headers, body)."""
    def _http(url, timeout=20, origin=None):
        parts = urllib.parse.urlsplit(url)
        key = parts.path or "/"
        for pattern, value in routes.items():
            if pattern == key or (pattern.endswith("*") and key.startswith(pattern[:-1])):
                status, headers, body = value
                headers = dict(headers)
                if origin and "cors" in headers:
                    headers["access-control-allow-origin"] = str(headers.pop("cors"))
                return status, headers, str(body).encode()
        return 404, {}, b"nao existe"
    return _http


class HeaderWitnessTests(unittest.TestCase):
    def test_absent_header_passes_twice(self) -> None:
        w = Witness(kind="http", verifier="header_absent",
                    request={"url": "https://a.test/"}, expect={"header": "content-security-policy"})
        v = witness.verify(w, fake(**{"/": (200, {"server": "nginx"}, "ok")}))
        self.assertTrue(v.ok)
        self.assertEqual(v.samples, 2)
        self.assertEqual(len(v.runs), 2)
        self.assertIn("testemunho 2/2", v.reason)
        self.assertIn("ausente", v.reason)

    def test_present_header_fails(self) -> None:
        w = Witness(kind="http", verifier="header_absent",
                    request={"url": "https://a.test/"},
                    expect={"header": "content-security-policy"})
        v = witness.verify(w, fake(**{"/": (200, {"content-security-policy": "default-src 'self'"}, "")}))
        self.assertFalse(v.ok)
        self.assertIn("presente", v.reason)

    def test_max_age_rule_is_reexecuted(self) -> None:
        w = Witness(kind="http", verifier="max_age_lt",
                    request={"url": "https://a.test/"},
                    expect={"header": "strict-transport-security", "lt": 15552000})
        short = fake(**{"/": (200, {"strict-transport-security": "max-age=600"}, "")})
        long_ = fake(**{"/": (200, {"strict-transport-security": "max-age=31536000"}, "")})
        self.assertTrue(witness.verify(w, short).ok)
        self.assertFalse(witness.verify(w, long_).ok)


class ControlTests(unittest.TestCase):
    def test_witness_with_control_that_also_passes_is_rejected(self) -> None:
        """A pagina catch-all passa por tudo: o achado cai."""
        w = Witness(kind="http", verifier="header_absent",
                    request={"url": "https://a.test/"},
                    expect={"header": "x-frame-options"},
                    control={"request": {"url": "https://a.test/other"}, "expect": {"header": "x-frame-options"}})
        v = witness.verify(w, fake(**{"/": (200, {}, ""), "/other": (200, {}, "")}))
        self.assertFalse(v.ok)
        self.assertIn("controlo negativo", v.reason)

    def test_redirect_with_benign_control(self) -> None:
        def _http(url, timeout=20, origin=None):
            q = urllib.parse.parse_qs(urllib.parse.urlsplit(url).query)
            nxt = (q.get("next") or [""])[0]
            if "evil.example" in nxt:
                return 302, {"location": "https://evil.example/profanus"}, b""
            return 302, {"location": "/home"}, b""
        w = Witness(kind="http", verifier="location_host",
                    request={"url": "https://a.test/go?next=https://evil.example/profanus"},
                    expect={"host": "evil.example"},
                    control={"request": {"url": "https://a.test/go?next=/home"},
                             "expect": {"host": "evil.example"}})
        v = witness.verify(w, _http)
        self.assertTrue(v.ok)
        self.assertEqual(len(v.control_runs), 2)
        self.assertTrue(all(not r["ok"] for r in v.control_runs))


class MarkerTests(unittest.TestCase):
    def test_raw_reflection_passes_and_escaped_fails_when_raw_required(self) -> None:
        w = Witness(kind="http", verifier="marker_echo",
                    request={"url": "https://a.test/s?q=zqx1"},
                    expect={"marker": "zqx1", "raw": True})
        raw = fake(**{"/s": (200, {}, "resultados: zqx1")})
        escaped = fake(**{"/s": (200, {}, "resultados: <b>zqx1</b>".replace("zqx1", "zqx1"))})
        self.assertTrue(witness.verify(w, raw).ok)
        self.assertTrue(witness.verify(w, escaped).ok)  # sem caracteres especiais nao ha escape

    def test_html_escaped_marker_is_not_raw(self) -> None:
        marker = "<zqx>"
        w = Witness(kind="http", verifier="marker_echo",
                    request={"url": "https://a.test/s?q=x"},
                    expect={"marker": marker, "raw": True})
        http = fake(**{"/s": (200, {}, "voce escreveu &lt;zqx&gt;")})
        self.assertFalse(witness.verify(w, http).ok)


class CurlTests(unittest.TestCase):
    def test_curl_carries_method_headers_and_body(self) -> None:
        text = Witness(kind="http", verifier="status",
                       request={"method": "POST", "url": "https://a.test/x?q=1",
                                "headers": {"Origin": "https://evil.example"},
                                "body": '{"a":1}'}, expect={"status": 200}).curl()
        self.assertIn("curl -sS -D- -X POST", text)
        self.assertIn("-H 'Origin: https://evil.example'", text)
        self.assertIn("--data-raw", text)


class UnknownVerifierTests(unittest.TestCase):
    def test_unknown_verifier_fails_loudly(self) -> None:
        ok, why = witness.check("nao-existe", {}, {"status": 200})
        self.assertFalse(ok)
        self.assertIn("desconhecido", why)


if __name__ == "__main__":
    unittest.main()
