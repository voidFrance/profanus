"""Testes do E3 offline. Nenhum pedido de rede: HTTP e nuclei vêm de fixtures/e3/.

Formato das gravações:
- ``http.json`` — mapa URL/path -> resposta, igual ao transporte offline
  (``sandbox.http_full``): ``status``, ``headers``, ``body`` e, opcionalmente,
  ``cors_origin``/``cors_credentials``. ``status: 0`` é a convenção de ``_get``
  para timeout/erro de transporte.
- ``e3-nuclei.jsonl`` — stdout exacto que ``tisme.run("nuclei ...")`` devolve.
"""
from __future__ import annotations

import json
import os
import tempfile
import unittest
import urllib.parse
from pathlib import Path
from unittest import mock

from profanus import cli, gates, tisme
from profanus.contract import (Asset, Candidate, Context, Limits, Observation,
                               StageResult, sha256_file)
from profanus.stages import e3_classes, e4_confirm

FIX = Path(__file__).resolve().parent.parent / "fixtures" / "e3"
EVIL = "https://evil.example"
SEVERITIES = {"critical", "high", "medium", "low", "info"}
CONFIANCES = {"proved", "version", "info"}


class Recorded:
    """Respostas gravadas, sem cache global e sem tocar na rede."""

    def __init__(self, scenario: str) -> None:
        self.dir = FIX / scenario
        self.raw = json.loads((self.dir / "http.json").read_text(encoding="utf-8"))
        self.urls: list[str] = []

    def _match(self, url: str) -> dict:
        parts = urllib.parse.urlsplit(url)
        path = parts.path or "/"
        if url in self.raw:
            return self.raw[url]
        if path in self.raw:
            return self.raw[path]
        for key, value in self.raw.items():
            if key.endswith("*") and path.startswith(key[:-1]):
                return value
        return {"status": 404, "headers": {}, "body": ""}

    def http(self, url: str, timeout: int = 20, origin: str | None = None) -> tuple[int, dict, bytes]:
        self.urls.append(url)
        r = self._match(url)
        headers = dict(r.get("headers") or {})
        if origin and r.get("cors_origin"):
            headers["access-control-allow-origin"] = str(r["cors_origin"])
            if r.get("cors_credentials"):
                headers["access-control-allow-credentials"] = "true"
        return int(r.get("status", 200)), headers, str(r.get("body", "")).encode("utf-8")

    def probe(self, url: str) -> tuple[int, str]:
        r = self._match(url)
        return int(r.get("status", 200)), str(r.get("body", ""))


def make_ctx(scenario: str, hosts: tuple[str, ...] = ("alvo.test",),
             endpoints: list[tuple[str, list[str]]] | None = None) -> tuple[Context, Recorded]:
    rec = Recorded(scenario)
    ctx = Context(run_id="t3", asset=Asset(kind="domain", value="alvo.test"),
                  workdir=tempfile.mkdtemp(prefix="e3-"), limits=Limits())
    if hosts:
        ctx.state["e0"] = StageResult(stage="e0", observations=[
            Observation(stage="e0", tool="httpx", target=h, kind="host", data={"host": h})
            for h in hosts])
    if endpoints:
        ctx.state["e1"] = StageResult(stage="e1", observations=[
            Observation(stage="e1", tool="katana", target=u, kind="endpoint", data={"params": p})
            for u, p in endpoints])
    ctx.state["http_full"] = rec.http
    return ctx, rec


def assert_evidence_sound(tc: unittest.TestCase, res: StageResult) -> None:
    """Contrato da evidência: path existente, sha256 e bytes consistentes."""
    manifest = {e["path"]: e for e in res.evidence}
    tc.assertTrue(res.candidates)
    for c in res.candidates:
        ev = c.evidence or {}
        path = ev.get("response_path") or ev.get("evidence_path")
        tc.assertTrue(path, "sem evidencia: " + c.title)
        tc.assertTrue(os.path.exists(path), path)
        tc.assertIn(path, manifest, "evidencia fora do manifesto: " + c.title)
        entry = manifest[path]
        tc.assertEqual(len(entry["sha256"]), 64, c.title)
        tc.assertEqual(sha256_file(path), entry["sha256"], c.title)
        tc.assertEqual(os.path.getsize(path), entry["bytes"], c.title)
        if ev.get("sha256"):
            tc.assertEqual(ev["sha256"], entry["sha256"], c.title)
        tc.assertIn(c.severity, SEVERITIES, c.title)
        tc.assertIn(c.confidence, CONFIANCES, c.title)


class OfflineE3(unittest.TestCase):
    scenario = ""

    def setUp(self) -> None:
        self._old_fixtures = tisme.fixtures_dir()
        tisme.enable_offline(str(FIX / self.scenario))
        self.addCleanup(self._restore_offline)
        self.ctx, self.rec = make_ctx(self.scenario)

    def _restore_offline(self) -> None:
        tisme.enable_offline(self._old_fixtures)
        tisme.disable_offline()

    def run_stage(self) -> StageResult:
        return e3_classes.run(self.ctx)


class ConfirmedFindingsTests(OfflineE3):
    scenario = "confirmed"

    def test_two_distinct_classes_have_consistent_evidence(self) -> None:
        res = self.run_stage()
        self.assertEqual(res.errors, [])
        self.assertEqual(len(res.candidates), 3)
        by_title = {c.title: c for c in res.candidates}
        jwt = by_title["JWT aceita alg=none"]
        idor = by_title["IDOR/BOLA: objeto de outro utilizador"]

        self.assertEqual(jwt.cwe, ["CWE-347"])
        self.assertEqual(idor.cwe, ["CWE-639"])
        self.assertNotEqual(jwt.cwe, idor.cwe)
        self.assertEqual(jwt.severity, "high")
        self.assertEqual(idor.severity, "medium")
        for c in (jwt, idor):
            self.assertEqual(c.stage, "e3")
            self.assertEqual(c.confidence, "proved")
            self.assertEqual(c.reachability, "proved")
            self.assertTrue(c.endpoint.startswith("https://alvo.test/"))
        self.assertEqual(jwt.evidence["template"], "jwt-none-alg")
        self.assertEqual(idor.evidence["template"], "idor-bola-user")
        assert_evidence_sound(self, res)

    def test_nuclei_line_noise_and_severity_normalized(self) -> None:
        res = self.run_stage()
        self.assertEqual({c.title for c in res.candidates},
                         {"JWT aceita alg=none", "IDOR/BOLA: objeto de outro utilizador",
                          "Segredo embutido no bundle"})
        secret = [c for c in res.candidates if c.title == "Segredo embutido no bundle"][0]
        self.assertEqual(secret.cwe, ["CWE-798"])
        self.assertEqual(secret.severity, "medium")  # "URGENT" não é severidade do contrato

    def test_nuclei_evidence_is_the_recorded_stdout(self) -> None:
        res = self.run_stage()
        ev = [e for e in res.evidence if e["file"].startswith("e3-nuclei-")]
        self.assertEqual(len(ev), 1)
        source = self.rec.dir / "e3-nuclei.jsonl"
        self.assertEqual(Path(ev[0]["path"]).read_bytes(), source.read_bytes())
        cov = [c for c in res.coverage if c.tool == "nuclei"][0]
        self.assertEqual(cov.tested, 3)
        self.assertEqual(cov.note, "https://alvo.test")

    def test_e1_params_are_counted_in_coverage_note(self) -> None:
        ctx, _ = make_ctx("confirmed", endpoints=[
            ("https://alvo.test/search?q=1", ["q"]),
            ("https://alvo.test/", []),
        ])
        res = e3_classes.run(ctx)
        cov = [c for c in res.coverage if c.tool == "urllib"][0]
        self.assertEqual(cov.tested, 1)
        self.assertEqual(cov.note, "cabecalhos/cors/cookies; 1 endpoints com parametros")


class HeaderClassesTests(OfflineE3):
    scenario = "headers"

    EXPECTED = {
        "HSTS ausente": (["CWE-319"], "medium"),
        "CSP ausente": (["CWE-693"], "medium"),
        "X-Content-Type-Options ausente": (["CWE-436"], "low"),
        "Protecao anti-framing ausente": (["CWE-1021"], "medium"),
        "Referrer-Policy ausente": (["CWE-200"], "low"),
        "Cookie sem Secure: sid": (["CWE-614"], "low"),
        "Cookie sem HttpOnly: sid": (["CWE-1004"], "low"),
        "Cookie sem SameSite: sid": (["CWE-1275"], "low"),
        "Server revela versao": (["CWE-200"], "low"),
        "X-Powered-By revela stack": (["CWE-200"], "low"),
        "CORS: origem curinga com credenciais": (["CWE-942"], "medium"),
    }

    def test_header_cookie_and_cors_classes(self) -> None:
        res = self.run_stage()
        self.assertEqual(res.errors, [])
        self.assertEqual(len(res.candidates), 11)
        got = {c.title: c for c in res.candidates}
        self.assertEqual(set(got), set(self.EXPECTED))
        for title, (cwe, severity) in self.EXPECTED.items():
            c = got[title]
            self.assertEqual(c.cwe, cwe, title)
            self.assertEqual(c.severity, severity, title)
            self.assertEqual(c.confidence, "proved", title)
            self.assertEqual(c.reachability, "exposed", title)
            self.assertEqual(len(c.key()), 16, title)
        self.assertEqual(len({c.key() for c in res.candidates}), 11)
        cors = got["CORS: origem curinga com credenciais"]
        self.assertEqual(cors.payload, EVIL)
        self.assertEqual(cors.evidence["acao"], "*")
        self.assertEqual(cors.evidence["acac"], "true")
        assert_evidence_sound(self, res)

    def test_snapshot_records_url_and_status(self) -> None:
        res = self.run_stage()
        snap = [e for e in res.evidence if e["file"].startswith("e3-http-")][0]
        data = json.loads(Path(snap["path"]).read_text(encoding="utf-8"))
        self.assertEqual(data["url"], "https://alvo.test")
        self.assertEqual(data["status"], 200)
        self.assertIn("server", data["headers"])

    def test_hsts_short_max_age_branch(self) -> None:
        ctx, _ = make_ctx("headers", hosts=("short-hsts.test",))
        res = e3_classes.run(ctx)
        self.assertEqual([c.title for c in res.candidates], ["HSTS com max-age curto"])
        c = res.candidates[0]
        self.assertEqual(c.cwe, ["CWE-319"])
        self.assertEqual(c.severity, "low")
        self.assertEqual(c.payload, "max-age=600")

    def test_csp_unsafe_inline_branch(self) -> None:
        ctx, _ = make_ctx("headers", hosts=("weak-csp.test",))
        res = e3_classes.run(ctx)
        self.assertEqual([c.title for c in res.candidates],
                         ["CSP com unsafe-inline/unsafe-eval"])
        c = res.candidates[0]
        self.assertEqual(c.cwe, ["CWE-693"])
        self.assertEqual(c.severity, "low")
        self.assertIn("unsafe-inline", c.payload)

    def test_cors_reflection_branch(self) -> None:
        ctx, _ = make_ctx("headers", hosts=("cors-reflect.test",))
        res = e3_classes.run(ctx)
        self.assertEqual([c.title for c in res.candidates], ["CORS reflete qualquer origem"])
        c = res.candidates[0]
        self.assertEqual(c.cwe, ["CWE-942"])
        self.assertEqual(c.severity, "medium")
        self.assertEqual(c.payload, EVIL)


class TargetSelectionTests(unittest.TestCase):
    def setUp(self) -> None:
        self._old_fixtures = tisme.fixtures_dir()
        tisme.enable_offline(str(FIX / "timeout"))
        self.addCleanup(self._restore_offline)

    def _restore_offline(self) -> None:
        tisme.enable_offline(self._old_fixtures)
        tisme.disable_offline()

    def test_asset_is_used_when_e0_is_absent(self) -> None:
        ctx, rec = make_ctx("timeout", hosts=())
        res = e3_classes.run(ctx)
        self.assertEqual(rec.urls[0], "https://alvo.test")
        self.assertEqual(res.observations[0].target, "https://alvo.test")

    def test_only_three_hosts_are_tested(self) -> None:
        ctx, rec = make_ctx("timeout", hosts=("a.test", "b.test", "c.test", "d.test"))
        res = e3_classes.run(ctx)
        tested = [o.target for o in res.observations if o.tool == "urllib"]
        self.assertEqual(tested, ["https://a.test", "https://b.test", "https://c.test"])
        # 2 sondas de esquema (https, http) + cabeçalhos + CORS por host
        cov = [c for c in res.coverage if c.tool == "urllib"][0]
        self.assertEqual(cov.tested, 3)


class TimeoutTests(OfflineE3):
    scenario = "timeout"

    def test_recorded_timeout_does_not_break_stage(self) -> None:
        res = self.run_stage()
        self.assertEqual(res.errors, [])
        self.assertEqual(res.candidates, [])
        self.assertEqual(len(res.observations), 1)
        signal = res.observations[0]
        self.assertEqual(signal.tool, "urllib")
        self.assertEqual(signal.data["status"], 0)
        self.assertEqual(signal.data["bytes"], 0)
        cov = [c for c in res.coverage if c.tool == "urllib"][0]
        self.assertEqual(cov.tested, 1)
        snap = [e for e in res.evidence if e["file"].startswith("e3-http-")][0]
        self.assertTrue(os.path.exists(snap["path"]))
        self.assertEqual(json.loads(Path(snap["path"]).read_text(encoding="utf-8"))["status"], 0)


class CoverageAndErrorTests(OfflineE3):
    scenario = "headers"

    def test_missing_nuclei_is_coverage_note_missing(self) -> None:
        with mock.patch.object(e3_classes.tisme, "have", return_value=False):
            res = self.run_stage()
        cov = [c for c in res.coverage if c.tool == "nuclei"]
        self.assertEqual(len(cov), 1)
        self.assertEqual(cov[0].note, "missing")
        self.assertEqual(cov[0].tested, 0)
        self.assertEqual(res.errors, [])
        self.assertEqual(len(res.evidence), 1)  # só o snapshot HTTP
        self.assertEqual(len(res.candidates), 11)

    def test_nuclei_exception_becomes_stage_error(self) -> None:
        with mock.patch.object(e3_classes.tisme, "run",
                               side_effect=RuntimeError("ssh caiu")):
            res = self.run_stage()
        self.assertEqual(len(res.errors), 1)
        self.assertIn("nuclei:", res.errors[0])
        self.assertIn("ssh caiu", res.errors[0])
        self.assertEqual(len(res.candidates), 11)


class RunBoundaryTests(unittest.TestCase):
    def test_transport_exception_is_captured_as_stage_error(self) -> None:
        out = tempfile.mkdtemp(prefix="e3-cli-")
        old = tisme.fixtures_dir()
        self.addCleanup(lambda: (tisme.enable_offline(old), tisme.disable_offline()))
        with mock.patch.object(e3_classes, "_get",
                               side_effect=TimeoutError("transporte caiu")):
            run = cli.run(Asset(kind="domain", value="alvo.test"), "e3", out,
                          remote="offline")
        res = run.stages["e3"]
        self.assertEqual(res.errors, ["TimeoutError('transporte caiu')"])
        self.assertEqual(run.findings, [])


class FalsePositiveGateTests(OfflineE3):
    scenario = "false-positive"

    def setUp(self) -> None:
        super().setUp()
        self.res = self.run_stage()
        self.by_title = {c.title: c for c in self.res.candidates}

    def _run_e4(self) -> StageResult:
        self.ctx.state["e3"] = self.res
        self.ctx.state["probe"] = self.rec.probe
        return e4_confirm.run(self.ctx)

    def test_fixture_has_exactly_two_proved_claims(self) -> None:
        self.assertEqual(set(self.by_title), {"XSS refletido em q", "SQLi por erro"})
        self.assertEqual(len(self.res.candidates), 2)
        for c in self.res.candidates:
            self.assertEqual(c.confidence, "proved")
        assert_evidence_sound(self, self.res)

    def test_reflection_without_execution_is_rejected(self) -> None:
        c = self.by_title["XSS refletido em q"]
        ok, why = gates.baseline_diff(c.endpoint, c.payload, self.rec.probe)
        self.assertFalse(ok)
        self.assertIn("resposta igual à baseline", why)

    def test_generic_500_is_rejected(self) -> None:
        c = self.by_title["SQLi por erro"]
        ok, why = gates.baseline_diff(c.endpoint, c.payload, self.rec.probe)
        self.assertFalse(ok)
        self.assertIn("resposta igual à baseline", why)

    def test_e4_drops_both_at_baseline(self) -> None:
        res4 = self._run_e4()
        self.assertEqual(self.ctx.state["e5_findings"], [])
        dropped = {o.data["title"]: o.data for o in res4.observations}
        self.assertEqual(set(dropped), {"XSS refletido em q", "SQLi por erro"})
        self.assertTrue(all(d["dropped_at"] == "baseline" for d in dropped.values()))

    def test_mutation_disabling_baseline_makes_the_real_test_fail(self) -> None:
        self._run_e4()
        self.assertEqual(self.ctx.state["e5_findings"], [])
        with mock.patch.object(gates, "baseline_diff",
                               return_value=(True, "mutante: portão desativado")):
            self._run_e4()
        self.assertEqual(len(self.ctx.state["e5_findings"]), 2)
        with self.assertRaises(AssertionError):
            self.assertEqual(self.ctx.state["e5_findings"], [],
                             "mutante passou: o teste não morde")

    def test_missing_evidence_is_rejected_by_reproduces(self) -> None:
        c = Candidate(stage="e3", title="sem prova", endpoint="https://alvo.test/search",
                      confidence="proved", severity="medium")
        ok, why = gates.reproduces(c, self.rec.probe)
        self.assertFalse(ok)
        self.assertIn("sem evidência", why)

    def test_dependency_only_is_rejected_by_reachable(self) -> None:
        c = Candidate(stage="e2", title="dependência", reachability="dependency-only")
        ok, why = gates.reachable(c)
        self.assertFalse(ok)
        self.assertIn("só dependência", why)


class CweNormalizationTests(unittest.TestCase):
    def test_scalar_list_prefix_and_empty(self) -> None:
        self.assertEqual(e3_classes._cwes({}), [])
        self.assertEqual(e3_classes._cwes({"cwe-id": []}), [])
        self.assertEqual(e3_classes._cwes({"cwe-id": 79}), ["CWE-79"])
        self.assertEqual(e3_classes._cwes({"cwe-id": "CWE-22"}), ["CWE-22"])
        self.assertEqual(e3_classes._cwes({"cwe-id": ["79", "CWE-89", " "]}),
                         ["CWE-79", "CWE-89"])


if __name__ == "__main__":
    unittest.main()
