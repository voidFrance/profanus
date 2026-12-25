"""F3 — o DOM XSS so se prova num browser, e so com call-back.

O teste que importa: o payload injetado no #executa, chama o OAST, e o E4 reexecuta-o
2 vezes com o mesmo veredicto; e a pagina COM a mesma fonte mas sem sink no produz nada.
Sem browser na maquina, os testes de browser dizem porque se saltaram (no falham em
silencio).
"""
from __future__ import annotations

import os
import sys
import tempfile
import unittest
from unittest import mock

from profanus import browser, gates, netguard, tisme, witness
from profanus.contract import Asset, Context, Limits, Observation, StageResult
from profanus.stages import e3c_browser, e4_confirm

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lab import FakeOast  # noqa: E402
from lab3 import JS_HASH, JS_SAFE, Lab3  # noqa: E402


def ctx_of(lab, paths: list[str], segundo=None) -> Context:
    ctx = Context(run_id="lab3", asset=Asset(kind="domain", value="lab3.test"),
                  workdir=tempfile.mkdtemp(prefix="profanus-f3-"),
                  limits=Limits(timeout=10, rps=50.0, profile="quick"),
                  remote="tisme", state={})
    ctx.state["http_full"] = witness.http_full
    ctx.state["probe"] = gates.http_probe(timeout=10)
    ctx.state["browser"] = browser.dom
    ctx.state["oast"] = FakeOast(lab)
    e1 = StageResult(stage="e1")
    for p in paths:
        url = lab.url(p)
        e1.observations.append(Observation(stage="e1", tool="lab3", target=url,
                                           kind="endpoint",
                                           data={"url": url, "params": [], "status": 200,
                                                 "source": "lab3"}))
    ctx.state["e1"] = e1
    return ctx


class AnalysisTests(unittest.TestCase):
    """A parte estatica, sem browser: e ela que decide ONDE vale a pena gastar um chrome."""

    def test_hash_com_sink_e_descodificador(self) -> None:
        sinks, how, param = e3c_browser.analysis(JS_HASH)
        self.assertTrue(sinks)
        self.assertIn("innerhtml", sinks)
        self.assertEqual(how, "hash")
        self.assertEqual(param, "")

    def test_textcontent_nao_e_sink(self) -> None:
        sinks, how, _ = e3c_browser.analysis(JS_SAFE)
        self.assertEqual(sinks, [])
        self.assertEqual(how, "")

    def test_o_payload_nao_leva_espacos_nem_aspas_duplas(self) -> None:
        """Sem espaco, o payload nao depende de a pagina descodificar o fragmento."""
        p = e3c_browser.payload_for("http://x.test/p")
        self.assertNotIn(" ", p)
        self.assertNotIn('"', p)
        self.assertIn("onload", p)
        self.assertTrue(p.startswith("<svg/"), p)


class BrowserArgvTests(unittest.TestCase):
    """Sem sandbox nao ha browser; o local so corre isolado. Offline, sem lancar o chromium."""

    def test_flags_nao_desligam_o_sandbox(self) -> None:
        self.assertNotIn("--no-sandbox", browser.FLAGS)
        argv = browser._argv("/usr/bin/chromium", "file:///x.html", 1000, "/tmp/p")
        self.assertFalse([a for a in argv if "no-sandbox" in a or "disable-setuid" in a])

    def test_local_corre_dentro_de_bwrap_sem_rede(self) -> None:
        with mock.patch("shutil.which", return_value="/usr/bin/bwrap"):
            argv = browser.local_argv("/usr/bin/chromium", "file:///srv/fx/a.html", 1000,
                                      "/tmp/profanus-chrome-x")
        self.assertEqual(argv[0], "/usr/bin/bwrap")
        self.assertIn("--unshare-net", argv)
        self.assertLess(argv.index("--unshare-net"), argv.index("/usr/bin/chromium"))
        self.assertNotIn("--no-sandbox", argv)
        ro_binds = [argv[i + 1:i + 3] for i, a in enumerate(argv) if a == "--ro-bind"]
        self.assertNotIn(["/", "/"], ro_binds)
        self.assertIn(["/usr", "/usr"], ro_binds)
        self.assertEqual(argv[-1], "file:///srv/fx/a.html")

    def test_local_recusa_rede_real_e_escopo(self) -> None:
        with mock.patch("shutil.which", return_value="/usr/bin/bwrap"):
            for url in ("https://alvo.test/", "http://203.0.113.7/", "ftp://x/"):
                with self.assertRaises(browser.BrowserUnavailable, msg=url):
                    browser.local_argv("/usr/bin/chromium", url, 1000, "/tmp/p")
            netguard.bind("alvo.test", ["203.0.113.7"], [80, 443])
            self.addCleanup(netguard.unbind)
            with self.assertRaises(browser.BrowserUnavailable):   # lab em loopback: so sem escopo
                browser.local_argv("/usr/bin/chromium", "http://127.0.0.1:8000/", 1000, "/tmp/p")

    def test_sem_bwrap_o_estagio_falha_sem_fallback(self) -> None:
        with mock.patch("shutil.which", return_value=None):
            with self.assertRaises(browser.BrowserUnavailable):
                browser.local_argv("/usr/bin/chromium", "file:///x.html", 1000, "/tmp/p")
        with mock.patch.object(browser, "where", return_value="local"), \
                mock.patch.object(browser, "local_bin", return_value="/usr/bin/chromium"), \
                mock.patch("shutil.which", return_value=None), \
                mock.patch("subprocess.run") as run:
            with self.assertRaises(browser.BrowserUnavailable):
                browser.dom("file:///x.html")
        self.assertNotIn("chromium", [c.args[0][0] for c in run.call_args_list if c.args])

    def test_remoto_vai_por_egress_target_sem_no_sandbox(self) -> None:
        seen = {}

        def fake(cmd, timeout=600, sudo=False, egress="none"):
            seen.update(cmd=cmd, egress=egress)
            return 0, "<html><body>x</body></html>"

        with mock.patch.object(browser, "where", return_value="tisme"), \
                mock.patch.object(browser, "remote_bin", return_value="/usr/bin/chromium"), \
                mock.patch.object(browser.netguard, "assert_public_url", return_value="203.0.113.7"), \
                mock.patch.object(tisme, "run", fake), mock.patch("subprocess.run"):
            _dom, status, _s, err = browser.dom("https://alvo.test/")
        self.assertEqual((status, seen["egress"]), (200, "target"), err)
        self.assertNotIn("no-sandbox", seen["cmd"])

    def test_remoto_sem_cerco_propaga(self) -> None:
        with mock.patch.object(browser, "where", return_value="tisme"), \
                mock.patch.object(browser, "remote_bin", return_value="/usr/bin/chromium"), \
                mock.patch.object(browser.netguard, "assert_public_url", return_value="203.0.113.7"), \
                mock.patch.object(tisme, "run", side_effect=tisme.EgressUnavailable("x")), \
                mock.patch("subprocess.run"):
            with self.assertRaises(tisme.EgressUnavailable):
                browser.dom("https://alvo.test/")


@unittest.skipUnless(browser.available(), "sem Chromium nesta maquina")
class BrowserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        # O lab vive em 127.0.0.1: o netguard (http_full) so o deixa passar com a escotilha.
        patcher = mock.patch.dict(os.environ, {"PROFANUS_ALLOW_PRIVATE": "1"})
        patcher.start()
        cls.addClassCleanup(patcher.stop)
        cls.lab = Lab3()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.lab.close()

    def test_o_browser_executa_javascript(self) -> None:
        dom, status, secs, err = browser.dom(
            "data:text/html,<div id=o></div><script>document.getElementById('o')"
            ".innerHTML='MARCA-ZQX'</script>")
        self.assertEqual(status, 200, err)
        self.assertIn("MARCA-ZQX", dom)
        self.assertLess(secs, 60)

    def test_dom_xss_provado_por_call_back_e_o_controlo_limpo(self) -> None:
        ctx = ctx_of(self.lab, ["/dom"])
        res = e3c_browser.run(ctx)
        self.assertEqual(len(res.candidates), 1, [(c.title, c.evidence) for c in res.candidates])
        cand = res.candidates[0]
        self.assertIn("DOM XSS", cand.title)
        self.assertIn("#", cand.endpoint)
        v = witness.verify(cand.witness, witness.http_full, timeout=10,
                           oast=ctx.state["oast"], driver=browser.dom)
        self.assertTrue(v.ok, v.reason)
        self.assertEqual(len(v.runs), 2)
        self.assertTrue(all(r["ok"] for r in v.runs), [r["why"] for r in v.runs])
        self.assertTrue(all(not r["ok"] for r in v.control_runs), [r["why"] for r in v.control_runs])

    def test_pagina_com_a_mesma_fonte_sem_sink_nao_da_achado(self) -> None:
        ctx = ctx_of(self.lab, ["/safe"])
        res = e3c_browser.run(ctx)
        self.assertEqual([c.title for c in res.candidates], [])
        self.assertTrue(res.coverage)
        self.assertIn("sem sink", res.coverage[0].note)
        linha = {r.cls: r for r in ctx.state["coverage_rows"]}["domxss"]
        self.assertIn("sem sink", linha.note)

    def test_o_funil_e3c_e4_promove_o_achado(self) -> None:
        ctx = ctx_of(self.lab, ["/dom", "/safe"])
        e3c = e3c_browser.run(ctx)
        ctx.state["e3c"] = e3c
        e4_confirm.run(ctx)
        findings = ctx.state["e5_findings"]
        titulos = [f.title for f in findings]
        self.assertTrue(any("DOM XSS" in t for t in titulos), titulos)
        for f in findings:
            self.assertTrue(f.verdict is not None and f.verdict.ok, (f.title, f.verdict))


if __name__ == "__main__":
    unittest.main(verbosity=2)
