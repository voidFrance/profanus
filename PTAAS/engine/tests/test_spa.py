"""SPA: o que o crawl de HTML perde, e que a analise do DOM e do bundle apanha."""
from __future__ import annotations

import os
import sys
import unittest
from unittest import mock

from profanus import browser, spa

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lab5 import Lab5  # noqa: E402


def _fetch(js: str):
    """O transporte que o teste injecta: devolve o bundle do lab sem rede."""
    body = ("fetch(\"/api/items?page=1\"); axios.get('/api/users/1'); "
            "$.get(\"/rest/legacy\"); const u=\"/static/logo.png\";")
    return 200, body.encode()


class SpaUnitTests(unittest.TestCase):
    def test_api_paths_le_o_bundle_e_ignora_estaticos(self) -> None:
        achados = spa.api_paths(_fetch("")[1].decode())
        self.assertIn("/api/items?page=1", achados)
        self.assertIn("/api/users/1", achados)
        self.assertIn("/rest/legacy", achados)
        self.assertNotIn("/static/logo.png", achados)

    def test_routes_so_do_mesmo_host(self) -> None:
        dom = ('<a href="/app/relatorios">r</a><a href="/app/faturas?page=2">f</a>'
               '<a href="https://fora.example/x">x</a><a href="/x.png">i</a>')
        rotas = spa.routes(dom, "http://127.0.0.1:9/")
        self.assertEqual(sorted(rotas), ["http://127.0.0.1:9/app/faturas?page=2",
                                         "http://127.0.0.1:9/app/relatorios"])


class SpaLabTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        # lab em 127.0.0.1: o netguard so o deixa passar com a escotilha
        patcher = mock.patch.dict(os.environ, {"PROFANUS_ALLOW_PRIVATE": "1"})
        patcher.start()
        cls.addClassCleanup(patcher.stop)
        cls.lab = Lab5()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.lab.close()

    def test_a_spa_e_crawlada_pelo_dom_e_pelo_bundle(self) -> None:
        if not browser.available():
            self.skipTest("sem browser nesta maquina")
        ends, ev = spa.endpoints(self.lab.base + "/", fetch=_fetch)
        urls = {e["url"] for e in ends}
        fontes = {e["source"] for e in ends}
        self.assertIn(self.lab.base + "/app/relatorios", urls)
        self.assertIn(self.lab.base + "/app/faturas?page=2", urls)
        self.assertIn("spa-dom", fontes)
        self.assertIn("spa-bundle", fontes)
        self.assertIn("/api/items?page=1", ev["api"])
        # o endpoint com query leva os params para o E3 (e o E3 testa-os)
        fatura = [e for e in ends if e["url"].endswith("/app/faturas?page=2")][0]
        self.assertEqual(fatura["params"], ["page"])
        self.assertTrue(ev["dom_bytes"] > 0)


class SpaE1Tests(unittest.TestCase):
    """O E1 so faz este crawl no perfil deep, e diz quantos endpoints ganhou."""

    @classmethod
    def setUpClass(cls) -> None:
        # lab em 127.0.0.1: o netguard so o deixa passar com a escotilha
        patcher = mock.patch.dict(os.environ, {"PROFANUS_ALLOW_PRIVATE": "1"})
        patcher.start()
        cls.addClassCleanup(patcher.stop)
        cls.lab = Lab5()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.lab.close()

    def _ctx(self, profile: str):
        import tempfile

        from profanus.contract import Asset, Context, Limits
        return Context(run_id="spa", asset=Asset(kind="domain", value="lab5.test"),
                       workdir=tempfile.mkdtemp(prefix="profanus-spa-"),
                       limits=Limits(profile=profile, timeout=10), state={})

    def test_o_e1_ganha_os_endpoints_que_so_existem_em_js(self) -> None:
        from profanus.stages import e1_surface
        if not browser.available():
            self.skipTest("sem browser nesta maquina")
        ev: list = []
        obs = e1_surface._from_spa(self._ctx("deep"), self.lab.base, [], None, None, 10, 0, ev)
        fontes = {o.data["source"] for o in obs}
        urls = {o.data["url"] for o in obs}
        self.assertIn("spa-dom", fontes)
        self.assertIn("spa-bundle", fontes)
        self.assertIn(self.lab.base + "/app/faturas?page=2", urls)
        self.assertEqual(len(ev), 1)
        self.assertTrue(ev[0]["file"].startswith("e1-spa-"))

    def test_o_perfil_standard_nao_paga_um_browser(self) -> None:
        from profanus.stages import e1_surface
        self.assertEqual(
            e1_surface._from_spa(self._ctx("standard"), self.lab.base, [], None, None, 10, 0, None),
            [])


if __name__ == "__main__":
    unittest.main(verbosity=2)
