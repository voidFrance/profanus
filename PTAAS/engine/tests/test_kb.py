from __future__ import annotations

import json
import os
import tempfile
import types
import unittest
from unittest import mock

from profanus import kb as kbmod
from profanus.contract import Asset, Finding, Limits
from profanus.stages import e5_report

HAS_GRAPH = kbmod.resolve_path() is not None


def _finding(cwe: str = "CWE-79", title: str = "XSS refletido no parâmetro q") -> Finding:
    return Finding(stage="e3", title=title, cwe=[cwe], endpoint="https://x.test/search?q=1", payload="q=<script>",
                   severity="medium", cvss=6.1, reachability="proved", confidence="proved",
                   evidence={"request": "GET /search?q=<script>"}, dedup_key="k1", id="F-01")


def _ctx(tmp: str, findings: list[Finding] | None = None) -> types.SimpleNamespace:
    return types.SimpleNamespace(run_id="t1", asset=Asset(kind="domain", value="x.test"), workdir=tmp,
                                 limits=Limits(), state={"e5_findings": findings or [_finding()], "tools": {}})


def _read(tmp: str) -> str:
    with open(os.path.join(tmp, "report.md"), encoding="utf-8") as fh:
        return fh.read()


@unittest.skipUnless(HAS_GRAPH, "sem graph.json (defina PROFANUS_KB)")
class KBTests(unittest.TestCase):
    def setUp(self) -> None:
        kbmod.KB.reset()
        self.kb = kbmod.KB.get()

    def tearDown(self) -> None:
        kbmod.KB.reset()

    def test_graph_loads(self) -> None:
        s = self.kb.summary()
        self.assertGreater(s["nodes"], 10_000)
        self.assertEqual(s["edges"], self.kb.edges)

    def test_cwe_profile_has_both_legs(self) -> None:
        c = self.kb.cwe("CWE-79")
        self.assertIsNotNone(c)
        self.assertTrue(c["mitigation"], "o CWE traz a mitigação no nó")
        self.assertTrue(c["techniques"], "perna vermelha: a fraqueza tem técnica")
        self.assertTrue(c["sigma"], "perna azul: há regra Sigma para o que a detecta")
        self.assertTrue(c["nist"], "há controle NIST na cadeia")

    def test_fix_is_short_and_stable(self) -> None:
        one, two = self.kb.fix("CWE-22"), self.kb.fix("CWE-22")
        self.assertEqual(one, two)
        self.assertLessEqual(len(one), 191)
        self.assertNotIn("[REF-", one)

    def test_known_cwe_absent_is_none_not_error(self) -> None:
        self.assertIsNone(self.kb.cwe("CWE-9д99"))
        self.assertEqual(self.kb.fix("CWE-9д99"), "")

    def test_cve_and_product(self) -> None:
        c = self.kb.cve("CVE-2021-44228")
        self.assertTrue(c and c["kev"])
        self.assertEqual(c["maturity"], "attacked")
        self.assertTrue(self.kb.product("Apache", "Log4j2"))

    def test_cve_traz_faixas_com_procedencia(self) -> None:
        c = self.kb.cve("CVE-2021-23017")
        self.assertTrue(c and c["ranges"])
        self.assertIn(c["version_source"], ("nvd", "osv", "nvd+osv"))
        self.assertTrue(c["version_checked_at"])
        self.assertTrue(any(r.get("cpe") and r.get("fixed") for r in c["ranges"]))

    def test_report_carries_the_kb(self) -> None:
        tmp = tempfile.mkdtemp()
        e5_report.run(_ctx(tmp))
        md = _read(tmp)
        self.assertIn("**Detecção (blue team):**", md)
        self.assertIn("**Exploração (ATT&CK):**", md)
        self.assertIn("## Base de conhecimento", md)
        self.assertIn("profanus-kb", md)

    def test_report_declara_grafo_consultado(self) -> None:
        tmp = tempfile.mkdtemp()
        e5_report.run(_ctx(tmp))
        md = _read(tmp)
        self.assertIn("grafo consultado", md)
        with open(os.path.join(tmp, "report.json"), encoding="utf-8") as fh:
            report = json.load(fh)
        kb = report["base_conhecimento"]
        self.assertTrue(kb["consultado"])
        self.assertFalse(kb["degradado"])
        self.assertEqual(kb["nos"], self.kb.summary()["nodes"])
        self.assertEqual(kb["arestas"], self.kb.edges)
        self.assertGreater(kb["nos"], 10_000)

    def test_report_is_deterministic_with_kb(self) -> None:
        a, b = tempfile.mkdtemp(), tempfile.mkdtemp()
        e5_report.run(_ctx(a))
        e5_report.run(_ctx(b))
        self.assertEqual(_read(a), _read(b))


class NoKBTests(unittest.TestCase):
    """Sem grafo no disco, o relatório continua a sair e declara análise degradada."""

    def test_report_without_graph(self) -> None:
        with mock.patch.object(kbmod, "resolve_path", return_value=None):
            kbmod.KB.reset()
            tmp = tempfile.mkdtemp()
            e5_report.run(_ctx(tmp))
            md = _read(tmp)
        self.assertIn("## Base de conhecimento", md)
        self.assertIn("análise degradada", md)
        self.assertIn("graph.json não encontrado", md)
        self.assertNotIn("**Detecção (blue team):**", md)
        self.assertIn("**Correção:**", md)
        self.assertIn("Codificar a saída", md)  # o texto curado do motor continua a valer
        with open(os.path.join(tmp, "report.json"), encoding="utf-8") as fh:
            report = json.load(fh)
        self.assertFalse(report["base_conhecimento"]["consultado"])
        self.assertTrue(report["base_conhecimento"]["degradado"])
        self.assertEqual(report["base_conhecimento"]["nos"], 0)
        self.assertEqual(report["base_conhecimento"]["arestas"], 0)
        kbmod.KB.reset()

    def test_profanus_kb_ausente_nao_usa_grafo_de_desenvolvimento(self) -> None:
        with mock.patch.dict(os.environ, {"PROFANUS_KB": "/tmp/profanus-kb-ausente/graph.json"}):
            kbmod.KB.reset()
            self.assertIsNone(kbmod.KB.get())
            tmp = tempfile.mkdtemp()
            e5_report.run(_ctx(tmp))
            md = _read(tmp)
        self.assertIn("análise degradada", md)
        kbmod.KB.reset()
