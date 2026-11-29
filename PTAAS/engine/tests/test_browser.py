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

from profanus import browser, gates, witness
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


@unittest.skipUnless(browser.available(), "sem Chromium nesta maquina")
class BrowserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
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
