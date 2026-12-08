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
        self.assertIn("## Cobertura", md)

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

    def test_coverage_table_includes_e5_row(self) -> None:
        e5_report.run(self.ctx)
        md = _read(self.tmp)
        self.assertIn("| e5 | report | 1 | 0 | report.md, report.json, report.sarif |", md)
        self.assertNotIn("| e5 | - | 0 | 0 | etapa não correu |", md)

        self.ctx.state["e5_findings"] = []
        e5_report.run(self.ctx)
        md_empty = _read(self.tmp)
        self.assertIn("| e5 | report | 0 | 0 | report.md, report.json, report.sarif |", md_empty)
        self.assertNotIn("| e5 | - | 0 | 0 | etapa não correu |", md_empty)

    def test_modo_cliente_e_o_default_com_guia_acionavel(self) -> None:
        with mock.patch.dict(os.environ, {"PROFANUS_REPORT_MODE": "cliente"}, clear=False):
            e5_report.run(self.ctx)
            md = _read(self.tmp)
            with open(os.path.join(self.tmp, "report.json"), encoding="utf-8") as fh:
                report = json.load(fh)
            with open(os.path.join(self.tmp, "report.sarif"), encoding="utf-8") as fh:
                sarif = json.load(fh)
        self.assertEqual(report["modo"], "cliente")
        self.assertIn("**Por que isso acontece:**", md)
        self.assertIn("**Impacto para o negócio:**", md)
        self.assertIn("**Para o desenvolvimento:**", md)
        self.assertIn("**Como validar a correção:**", md)
        self.assertIn("<summary>Detalhes técnicos, evidências e reprodução</summary>", md)
        self.assertEqual(report["findings"][0]["guia"]["causa"],
                         e5_report.GUIA["xss"]["causa"])
        self.assertEqual(sarif["runs"][0]["properties"]["modo"], "cliente")
        self.assertIn("guia", sarif["runs"][0]["results"][0]["properties"])

    def test_modo_dev_mantem_diagnostico_tecnico_sem_detalhes_recolhidos(self) -> None:
        with mock.patch.dict(os.environ, {"PROFANUS_REPORT_MODE": "dev"}, clear=False):
            e5_report.run(self.ctx)
            md = _read(self.tmp)
            with open(os.path.join(self.tmp, "report.json"), encoding="utf-8") as fh:
                report = json.load(fh)
        self.assertEqual(report["modo"], "dev")
        self.assertIn("**Diagnóstico técnico:**", md)
        self.assertIn("```http", md)
        self.assertNotIn("**Para o desenvolvimento:**", md)
        self.assertNotIn("<summary>Detalhes técnicos, evidências e reprodução</summary>", md)

    def test_modo_cliente_explicito_vence_node_env_development(self) -> None:
        with mock.patch.dict(os.environ, {"PROFANUS_REPORT_MODE": "cliente",
                                          "NODE_ENV": "development"}, clear=False):
            e5_report.run(self.ctx)
            with open(os.path.join(self.tmp, "report.json"), encoding="utf-8") as fh:
                report = json.load(fh)
        self.assertEqual(report["modo"], "cliente")

    def test_guia_de_header_e_especifico_para_referrer_policy(self) -> None:
        finding = _finding()
        finding.title = "Referrer-Policy ausente"
        finding.cwe = ["CWE-200"]
        self.ctx.state["e5_findings"] = [finding]
        with mock.patch.dict(os.environ, {"PROFANUS_REPORT_MODE": "cliente"}, clear=False):
            e5_report.run(self.ctx)
            md = _read(self.tmp)
        self.assertIn("**Por que isso acontece:** A resposta não envia Referrer-Policy", md)
        self.assertIn("Definir Referrer-Policy: strict-origin-when-cross-origin", md)
        self.assertNotIn("Remover Server/X-Powered-By", md)


if __name__ == "__main__":
    unittest.main()
