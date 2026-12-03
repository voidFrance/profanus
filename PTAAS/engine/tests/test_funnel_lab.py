"""F1 ponta a ponta: E3 (sondas) -> E4 (portoes) contra um alvo de laboratorio.

Este e o teste que o plano pede como criterio de saida do F1: uma vulnerabilidade de
injecao provada num alvo nosso, e o alvo bom limpo. Se o funil deixar passar um achado
contra `/bom`, e falso positivo e este teste falha.
"""
from __future__ import annotations

import os
import sys
import tempfile
import unittest
from unittest import mock

from profanus import gates, tisme, witness
from profanus.contract import Asset, Context, Limits, Observation, StageResult
from profanus.stages import e3_classes, e4_confirm

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lab import FakeOast, Lab  # noqa: E402

ROTAS = [
    ("/xss", ["q"]), ("/xss-escapado", ["q"]), ("/sqli", ["id"]),
    ("/sqli-bool", ["id"]), ("/ssti", ["name"]), ("/lfi", ["file"]),
    ("/crlf", ["u"]), ("/ssrf", ["url"]), ("/cmdi", ["cmd"]),
]
BOM = ("/bom", ["q", "id", "name", "file", "u", "url", "cmd"])

ESPERADOS = [
    "XSS refletido (param q)",
    "SQLi por erro (param id)",
    "SQLi booleana (param id)",
    "SSTI (param name)",
    "LFI/traversal (param file)",
    "CRLF/injecao de header (param u)",
    "SSRF (param url)",
    "Injecao de comando (param cmd)",
]


class FunnelLabTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        # lab em 127.0.0.1: o netguard so o deixa passar com a escotilha
        patcher = mock.patch.dict(os.environ, {"PROFANUS_ALLOW_PRIVATE": "1"})
        patcher.start()
        cls.addClassCleanup(patcher.stop)
        cls.lab = Lab()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.lab.close()

    def ctx(self) -> Context:
        workdir = tempfile.mkdtemp(prefix="profanus-lab-")
        ctx = Context(run_id="lab", asset=Asset(kind="domain", value="lab.test"),
                      workdir=workdir, limits=Limits(profile="standard", timeout=10),
                      remote="tisme", state={})
        ctx.state["http_full"] = witness.http_full
        ctx.state["probe"] = gates.http_probe(timeout=10)
        ctx.state["oast"] = FakeOast(self.lab)
        e1 = StageResult(stage="e1")
        for path, params in ROTAS + [BOM]:
            url = self.lab.url(path)
            for p in params:
                e1.observations.append(Observation(
                    stage="e1", tool="lab", target=url, kind="endpoint",
                    data={"url": url, "params": [p], "status": 200,
                          "source": "lab"}))
        ctx.state["e1"] = e1
        return ctx

    def test_injection_classes_are_proved_and_the_good_target_survives(self) -> None:
        ctx = self.ctx()
        with mock.patch.object(tisme, "have", return_value=False):
            e3 = e3_classes.run(ctx)
        ctx.state["e3"] = e3
        e4 = e4_confirm.run(ctx)
        findings = ctx.state["e5_findings"]
        titulos = {f.title for f in findings}
        for esperado in ESPERADOS:
            self.assertIn(esperado, titulos, "faltou: " + esperado + " | tenho " + str(sorted(titulos)))
        # o alvo bom nao pode produzir UM achado
        bons = [f.title + " @ " + str(f.instances) for f in findings
                if self.lab.base + "/bom" in " ".join(f.instances)]
        self.assertEqual(bons, [], "falso positivo no alvo bom")
        # e todo o achado trouxe testemunho reexecutado
        for f in findings:
            self.assertEqual(f.proof, "witness", f.title)
            self.assertTrue((f.gate_log.get("witness") or {}).get("pass"), f.title)
        # a matriz de cobertura declara as classes testadas
        rows = {r.cls: r for r in ctx.state["coverage_rows"]}
        for cls in ("xss", "sqli", "ssti", "lfi", "crlf", "ssrf", "cmdi"):
            self.assertGreater(rows[cls].tested, 0, cls)
            self.assertEqual(rows[cls].state(), "Testado", cls)

    def test_the_escaped_reflection_is_not_xss(self) -> None:
        ctx = self.ctx()
        with mock.patch.object(tisme, "have", return_value=False):
            e3 = e3_classes.run(ctx)
        xss = [c for c in e3.candidates if "XSS" in c.title]
        urls = [c.witness.request["url"] for c in xss]
        self.assertTrue(any("/xss?q=" in u for u in urls), urls)       # a rota que reflete cru
        self.assertFalse(any("/xss-escapado" in u for u in urls), urls)  # a que escapa o '<'
        # /ssti tambem ecoa o param cru: o achado dele e legitimo, nao e ruido


if __name__ == "__main__":
    unittest.main()
