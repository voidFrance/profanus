from __future__ import annotations

import hashlib
import json
import os
import tempfile
import types
import unittest
from unittest import mock

from profanus.contract import Asset, Coverage, Finding, Limits
from profanus.stages import e5_report


def _finding() -> Finding:
    return Finding(stage="e3", title="XSS refletido no parâmetro q", cwe=["CWE-79"],
                   endpoint="https://x.test/search?q=1", payload="q=<script>", severity="medium",
                   cvss=6.1, reachability="proved", confidence="proved",
                   evidence={"request": "GET /search?q=<script>"},
                   dedup_key="k1", id="F-01")


def _ctx(tmp: str, findings: list[Finding] | None = None) -> types.SimpleNamespace:
    return types.SimpleNamespace(
        run_id="t1", asset=Asset(kind="domain", value="x.test"), workdir=tmp, limits=Limits(),
        state={"e5_findings": findings if findings is not None else [_finding()],
               "e4": types.SimpleNamespace(coverage=[Coverage(stage="e4", tool="gates", tested=5, skipped=4,
                                                              note="1 promovido")]),
               "e0": types.SimpleNamespace(coverage=[Coverage(stage="e0", tool="httpx", tested=3,
                                                              note="ok")]),
               "tools": {"nuclei": "3.11.1"}})


def _read(tmp: str, name: str = "report.md") -> str:
    with open(os.path.join(tmp, name), encoding="utf-8") as fh:
        return fh.read()


class E5Tests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.mkdtemp()
        self.ctx = _ctx(self.tmp)

    def test_report_md_has_reproduction(self) -> None:
        res = e5_report.run(self.ctx)
        md = _read(self.tmp)
        self.assertIn("Reproduzir", md)
        self.assertIn("curl -sS", md)
        self.assertIn("XSS refletido", md)
        self.assertIn("| e0 | httpx | 3 | 0 |", md)
        self.assertIn("alvo: x.test", md)
        self.assertTrue(res.coverage)

    def test_sarif_valid(self) -> None:
        e5_report.run(self.ctx)
        with open(os.path.join(self.tmp, "report.sarif"), encoding="utf-8") as fh:
            sarif = json.load(fh)
        self.assertEqual(sarif["version"], "2.1.0")
        run0 = sarif["runs"][0]
        self.assertIn("rules", run0["tool"]["driver"])
        self.assertEqual(run0["tool"]["driver"]["rules"][0]["id"], "CWE-79")
        self.assertEqual(run0["results"][0]["ruleId"], "CWE-79")
        self.assertEqual(run0["results"][0]["level"], "warning")

    def test_empty_run_is_still_a_report(self) -> None:
        self.ctx.state["e5_findings"] = []
        e5_report.run(self.ctx)
        md = _read(self.tmp)
        self.assertIn("Nenhum achado", md)
        with open(os.path.join(self.tmp, "report.sarif"), encoding="utf-8") as fh:
            sarif = json.load(fh)
        self.assertEqual(sarif["runs"][0]["results"], [])

    def test_report_is_deterministic_and_has_no_volatile_clock(self) -> None:
        e5_report.run(self.ctx)
        first = _read(self.tmp)
        # Se o relatório voltar a olhar para o relógio, o teste falha aqui.
        with mock.patch.object(e5_report.time, "strftime", side_effect=AssertionError("timestamp volátil")):
            e5_report.run(self.ctx)
        self.assertEqual(first, _read(self.tmp))

    def test_header_version_summary_and_sections(self) -> None:
        e5_report.run(self.ctx)
        md = _read(self.tmp)
        self.assertIn("report: 1", md)
        self.assertIn('contrato: "1"', md)
        self.assertIn("| Run | `t1` |", md)
        self.assertIn("| Alvo | `domain` `x.test` |", md)
        self.assertIn("| Formato | report 1 |", md)
        self.assertIn("| critical | 0 |", md)
        self.assertIn("| medium | 1 |", md)
        self.assertIn("| **total** | **1** |", md)
        self.assertIn("**Descrição:**", md)
        self.assertIn("**Impacto:** confirmado no alvo", md)
        self.assertIn("**Correção:**", md)
        self.assertIn("https://cwe.mitre.org/data/definitions/79.html", md)
        self.assertIn("## Plano de correção por CWE", md)
        self.assertIn("| CWE-79 | 1 | medium |", md)
        self.assertIn("## Cobertura", md)

    def test_remediation_especifica_tem_prioridade_no_plano_cwe(self) -> None:
        f = _finding()
        f.cwe = ["CWE-639"]
        f.remediation = "Checar tenant_id da sessão em GET /api/orders/:id."
        self.ctx.state["e5_findings"] = [f]
        e5_report.run(self.ctx)
        md = _read(self.tmp)
        self.assertIn("## Plano de correção por CWE", md)
        self.assertIn("| CWE-639 | 1 | medium | Checar tenant_id da sessão em GET /api/orders/:id.", md)
        self.assertIn("https://cwe.mitre.org/data/definitions/639.html", md)

    def test_catalogo_cwe_5_1_completo_e_top25_2026(self) -> None:
        from profanus import cwe_catalog
        meta = cwe_catalog.meta()
        self.assertEqual(meta["version"], "5.1")
        self.assertEqual(meta["total"], 985)
        self.assertEqual(len(meta["top25_2026"]), 25)
        for cid in meta["top25_2026"]:
            self.assertIn(cid, e5_report.REMEDIATION)
        c1478 = cwe_catalog.get("cwe-1478")
        self.assertIsNotNone(c1478)
        assert c1478 is not None
        self.assertEqual(c1478["name"], "Persistence of Data with Incorrect Type")
        self.assertTrue(cwe_catalog.fix("CWE-1478"))
        self.assertIn("CWE-1478", e5_report.REMEDIATION)

    def test_evidence_path_relative_and_sha256_recomputed(self) -> None:
        evidence_dir = os.path.join(self.tmp, "ev")
        os.makedirs(evidence_dir, exist_ok=True)
        path = os.path.join(evidence_dir, "proof.txt")
        content = b"status: 200\nx-frame-options: ausente\n"
        with open(path, "wb") as fh:
            fh.write(content)
        expected = hashlib.sha256(content).hexdigest()

        finding = _finding()
        # Digest registado de propósito errado: o ficheiro manda.
        finding.evidence["response_path"] = path
        finding.evidence["sha256"] = "0" * 64
        self.ctx.state["e5_findings"] = [finding]

        e5_report.run(self.ctx)
        md = _read(self.tmp)
        self.assertIn("| `ev/proof.txt` | `" + expected + "` |", md)
        self.assertNotIn("0" * 64, md)

    def test_missing_evidence_falls_back_to_recorded_digest(self) -> None:
        recorded = "a" * 64
        finding = _finding()
        finding.evidence["evidence_path"] = "/var/lib/profanus/ev/sumiu.json"
        finding.evidence["sha256"] = recorded
        self.ctx.state["e5_findings"] = [finding]

        e5_report.run(self.ctx)
        md = _read(self.tmp)
        self.assertIn("`" + recorded + "`", md)

    def test_report_json_is_versioned(self) -> None:
        e5_report.run(self.ctx)
        with open(os.path.join(self.tmp, "report.json"), encoding="utf-8") as fh:
            report = json.load(fh)
        self.assertEqual(report["report"], 1)
        self.assertEqual(report["contrato"], "1")
        self.assertEqual(report["findings"][0]["id"], "F-01")


if __name__ == "__main__":
    unittest.main()
