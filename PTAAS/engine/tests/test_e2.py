"""Testes do E2. Offline: base de CVEs gravada em fixtures/offline/cve-db.json."""
from __future__ import annotations

import json
import os
import tempfile
import unittest
from unittest import mock

from profanus import gates, kb as kbmod
from profanus.contract import Asset, Context, Limits, Observation, StageResult
from profanus.stages import e2_cve


def _ctx(components: list[tuple[str, str]]) -> Context:
    c = Context(run_id="t2", asset=Asset(kind="domain", value="exemplo.pt"),
                workdir=tempfile.mkdtemp(prefix="e2-"), limits=Limits())
    obs = [Observation(stage="e0", tool="httpx", target="exemplo.pt", kind="component",
                       data={"name": n, "version": v, "via": "header", "host": "exemplo.pt"})
           for n, v in components]
    c.state["e0"] = StageResult(stage="e0", observations=obs)
    return c


def _grafo(nodes: list[dict]) -> str:
    path = os.path.join(tempfile.mkdtemp(prefix="kb-e2-"), "graph.json")
    with open(path, "w", encoding="utf-8") as fh:
        json.dump({"meta": {}, "nodes": nodes, "edges": []}, fh)
    return path


def _no_com_faixa(cve: str = "CVE-2099-0001", produto: str = "widget",
                  faixas: list[dict] | None = None) -> dict:
    if faixas is None:
        faixas = [{"source": "nvd", "cpe": "cpe:2.3:a:acme:%s:*:*:*:*:*:*:*:*" % produto,
                   "introduced": "1.0", "fixed": "2.0"}]
    return {"id": cve, "type": "cve", "label": "Widget vulnerability", "product": produto,
            "version_source": "nvd", "version_checked_at": "2026-12-08", "ranges": faixas}


class E2Tests(unittest.TestCase):
    """Comportamento da base local, isolado do grafo real da máquina."""

    def setUp(self) -> None:
        kbmod.KB.reset()
        self._sem_grafo = mock.patch.object(kbmod, "resolve_path", return_value=None)
        self._sem_grafo.start()

    def tearDown(self) -> None:
        self._sem_grafo.stop()
        kbmod.KB.reset()

    def test_version_in_range_becomes_candidate(self) -> None:
        ctx = _ctx([("nginx", "1.18.0")])
        res = e2_cve.run(ctx)
        self.assertEqual(len(res.candidates), 1)
        cand = res.candidates[0]
        self.assertEqual(cand.cve, ["CVE-2021-23017"])
        self.assertEqual(cand.confidence, "version")
        self.assertTrue(os.path.exists(cand.evidence["evidence_path"]))
        self.assertEqual(len(cand.evidence["sha256"]), 64)
        self.assertEqual(res.errors, [])

    def test_version_outside_range_is_not_a_finding(self) -> None:
        res = e2_cve.run(_ctx([("nginx", "1.22.0")]))
        self.assertEqual(res.candidates, [])

    def test_unknown_product_is_info_not_invented_cve(self) -> None:
        res = e2_cve.run(_ctx([("Caddy", "2.7.0")]))
        self.assertEqual(res.candidates, [])
        info = [o for o in res.observations if o.kind == "signal"]
        self.assertTrue(info)
        self.assertEqual(info[0].data["info"], "componente sem CPE")

    def test_alias_and_cpe_rows_exposed_to_next_stage(self) -> None:
        ctx = _ctx([("Apache", "2.4.49")])
        res = e2_cve.run(ctx)
        self.assertEqual(res.candidates[0].cve, ["CVE-2021-41773"])
        self.assertIn("CVE-2021-41773", ctx.state["components"])
        rows = ctx.state["cpe_rows"]
        self.assertTrue(any(r["cve"] == "CVE-2021-41773" for r in rows))
        self.assertEqual(len(res.evidence), 1)


class E2GrafoTests(unittest.TestCase):
    """Os quatro casos do contrato de faixas, com um grafo mínimo e controlado."""

    def _run(self, nodes: list[dict], componente: tuple[str, str]):
        path = _grafo(nodes)
        with mock.patch.object(kbmod, "resolve_path", return_value=path):
            kbmod.KB.reset()
            try:
                return e2_cve.run(_ctx([componente]))
            finally:
                kbmod.KB.reset()

    def test_grafo_versao_dentro_da_faixa_vira_achado(self) -> None:
        res = self._run([_no_com_faixa()], ("widget", "1.5"))
        cand = next(c for c in res.candidates if c.cve == ["CVE-2099-0001"])
        self.assertEqual(cand.confidence, "version")
        self.assertEqual(cand.evidence["version_status"], "versao_desatualizada")
        self.assertEqual(cand.evidence["version_source"], "nvd")
        self.assertEqual(cand.evidence["fixed_version"], "2.0")

    def test_grafo_versao_fora_da_faixa_nao_e_achado(self) -> None:
        res = self._run([_no_com_faixa()], ("widget", "2.5"))
        self.assertEqual(res.candidates, [])
        sinais = [o for o in res.observations if o.tool == "kb-versoes"]
        self.assertTrue(any(o.data["status"] == "fora_da_faixa" for o in sinais))

    def test_grafo_cve_sem_faixa_e_nao_verificavel(self) -> None:
        no = {"id": "CVE-2099-0002", "type": "cve", "label": "Sem range", "product": "widget",
              "version_checked_at": "2026-12-08"}
        res = self._run([no], ("widget", "1.5"))
        self.assertEqual(res.candidates, [])
        sinais = [o for o in res.observations if o.tool == "kb-versoes"]
        self.assertTrue(any(o.data["status"] == "nao_verificavel" for o in sinais))
        self.assertTrue(any("não verificável" in o.data["info"] for o in sinais))

    def test_grafo_produto_casa_por_alias(self) -> None:
        no = _no_com_faixa("CVE-2099-0003", "http_server", [
            {"source": "nvd", "cpe": "cpe:2.3:a:apache:http_server:*:*:*:*:*:*:*:*",
             "introduced": "2.4.49", "last_affected": "2.4.50"},
        ])
        no["vendor"] = "Apache"
        res = self._run([no], ("Apache", "2.4.49"))
        cand = next(c for c in res.candidates if c.cve == ["CVE-2099-0003"])
        self.assertEqual(cand.evidence["product_key"], "http_server")
        self.assertEqual(cand.evidence["fixed_version"], "")

    def test_grafo_faixa_unificada_alimenta_portao_e4(self) -> None:
        linhas = [{"cve": "CVE-2099-0001", "introduced": "1.0", "fixed": "2.0"}]
        ok, _ = gates.cpe_range_ok({"version": "1.5"}, "CVE-2099-0001", linhas)
        fora, _ = gates.cpe_range_ok({"version": "2.0"}, "CVE-2099-0001", linhas)
        self.assertTrue(ok)
        self.assertFalse(fora)

    def test_grafo_alias_de_familia_log4j(self) -> None:
        no = _no_com_faixa("CVE-2099-0004", "Log4j2", [
            {"source": "nvd", "cpe": "cpe:2.3:a:apache:log4j-core:*:*:*:*:*:*:*:*",
             "introduced": "2.0", "fixed": "2.15"},
        ])
        no["vendor"] = "Apache"
        res = self._run([no], ("Log4j2", "2.14.1"))
        cand = next(c for c in res.candidates if c.cve == ["CVE-2099-0004"])
        self.assertEqual(cand.evidence["fixed_version"], "2.15")


if __name__ == "__main__":
    unittest.main()