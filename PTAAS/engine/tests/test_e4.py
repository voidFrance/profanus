from __future__ import annotations

import json
import os
import tempfile
import types
import unittest
from pathlib import Path

from profanus.contract import Asset, Candidate, Limits
from profanus.stages import e4_confirm

FIX = Path(__file__).resolve().parent.parent / "fixtures" / "e4-candidates.json"


def _probe(url: str) -> tuple[int, str]:
    if "<script>" in url:
        return 200, "resultados: <script>alert(1)</script>"
    if "1=1" in url:
        return 200, "linha extra (boolean verdadeiro)"
    return 200, "static page"


class E4Tests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.mkdtemp()
        self.resp = os.path.join(self.tmp, "resp.txt")
        with open(self.resp, "w", encoding="utf-8") as fh:
            fh.write("HTTP/1.1 200 OK\n\nstatic page")
        raw = json.loads(FIX.read_text(encoding="utf-8"))
        cands = []
        for d in raw:
            d = dict(d)
            d["evidence"] = dict(d.get("evidence") or {})
            if d["evidence"].get("response_path"):
                d["evidence"]["response_path"] = self.resp
            cands.append(Candidate(**d))
        cands[3].dedup_key = cands[0].key()
        self.cands = cands
        self.ctx = types.SimpleNamespace(
            run_id="t", asset=Asset(kind="domain", value="x.test"), workdir=self.tmp,
            limits=Limits(), state={"e3": types.SimpleNamespace(candidates=list(cands)),
                                    "probe": _probe,
                                    "suppress": [{"dedup_key": "suppressed-one", "reason": "FP revisto",
                                                  "until": "2027-01-01"}]})

    def test_exactly_one_finding(self) -> None:
        res = e4_confirm.run(self.ctx)
        findings = self.ctx.state["e5_findings"]
        self.assertEqual(len(findings), 1, [f.title for f in findings])
        self.assertEqual(findings[0].id, "F-01")
        self.assertIn("CWE-79", findings[0].cwe)
        self.assertTrue(res.coverage and res.coverage[0].tested == 5)

    def test_gate_log_explains_why(self) -> None:
        e4_confirm.run(self.ctx)
        dropped = {o.data["title"]: o.data for o in e4_confirm.run(self.ctx).observations}
        self.assertTrue(any(d["dropped_at"] == "baseline" for d in dropped.values()))
        self.assertTrue(any(d["dropped_at"] == "dedup" for d in dropped.values()))
        self.assertTrue(any(d["dropped_at"] == "suppress" for d in dropped.values()))
        self.assertTrue(any(d["dropped_at"] == "reproduces" for d in dropped.values()))

    def test_severity_capped_by_reachability(self) -> None:
        c = Candidate(stage="e2", title="x", cvss=9.8, severity="critical", reachability="dependency-only")
        self.assertEqual(e4_confirm.contextual(c), "low")
        c.reachability = "exposed"
        self.assertEqual(e4_confirm.contextual(c), "high")
        c.reachability = "proved"
        self.assertEqual(e4_confirm.contextual(c), "critical")

    def test_witness_ok_nao_cai_por_html_dinamico_no_reproduces(self) -> None:
        from profanus.contract import Witness
        calls = {"n": 0}

        def dynamic_probe(_url: str) -> tuple[int, str]:
            calls["n"] += 1
            return 200, f"<html>nonce-{calls['n']}</html>"

        def http_full(url: str, timeout: int = 20, origin=None):
            if "ctrl=1" in url:
                return 200, {"x-content-type-options": "nosniff"}, b"ok"
            return 308, {}, b"Redirecting..."

        c = Candidate(
            stage="e3e",
            title="Redirect sem X-Content-Type-Options",
            cwe=["CWE-693"],
            endpoint="http://x.test/",
            payload="GET / HTTP/1.1",
            severity="low",
            confidence="proved",
            reachability="proved",
            evidence={"response_path": self.resp, "evidence_path": self.resp},
            witness=Witness(
                kind="http",
                verifier="header_absent",
                request={"method": "GET", "url": "http://x.test/"},
                expect={"header": "x-content-type-options"},
                control={
                    "request": {"method": "GET", "url": "http://x.test/?ctrl=1"},
                    "expect": {"header": "x-content-type-options"},
                },
                samples=2,
            ),
            proof="witness",
        )
        ctx = types.SimpleNamespace(
            run_id="t",
            asset=Asset(kind="domain", value="x.test"),
            workdir=self.tmp,
            limits=Limits(),
            state={
                "e3e": types.SimpleNamespace(candidates=[c]),
                "probe": dynamic_probe,
                "http_full": http_full,
            },
        )
        e4_confirm.run(ctx)
        findings = ctx.state["e5_findings"]
        self.assertEqual(len(findings), 1)
        self.assertEqual(calls["n"], 0)


if __name__ == "__main__":
    unittest.main()
