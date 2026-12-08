from __future__ import annotations

import json
import os
import tempfile
import types
import unittest
from pathlib import Path

from profanus.contract import Asset, Candidate, CoverageRow, Limits, Witness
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

    def test_witness_header_survives_dynamic_body_nonce(self) -> None:
        """Achado de header provado 2/2 pelo witness sobrevive mesmo com corpo HTML dinamico (nonce)."""
        counter = {"n": 0}

        def dynamic_http_full(url: str, timeout: int = 20, origin: str | None = None):
            counter["n"] += 1
            nonce = f"nonce-{counter['n']}"
            headers = {
                "content-security-policy": f"default-src 'self'; script-src 'nonce-{nonce}' 'unsafe-inline'"
            }
            body = f"<html><script nonce='{nonce}'>boot()</script></html>".encode("utf-8")
            return 200, headers, body

        def dynamic_probe(url: str) -> tuple[int, str]:
            counter["n"] += 1
            return 200, f"<html><script nonce='nonce-{counter['n']}'>boot()</script></html>"

        cand = Candidate(
            stage="e3",
            title="CSP com unsafe-inline/unsafe-eval",
            cwe=["CWE-693"],
            endpoint="https://next.test/",
            payload="default-src 'self'; script-src 'unsafe-inline'",
            confidence="proved",
            severity="low",
            reachability="exposed",
            evidence={"response_path": self.resp},
            witness=Witness(
                kind="http",
                verifier="header_regex",
                request={"method": "GET", "url": "https://next.test/"},
                expect={"header": "content-security-policy", "regex": "unsafe-(inline|eval)"},
                samples=2,
            ),
            proof="witness",
        )
        ctx = types.SimpleNamespace(
            run_id="t-nonce",
            asset=Asset(kind="domain", value="next.test"),
            workdir=self.tmp,
            limits=Limits(),
            state={
                "e3": types.SimpleNamespace(candidates=[cand]),
                "http_full": dynamic_http_full,
                "probe": dynamic_probe,
                "coverage_rows": [CoverageRow(cls="headers", applicable=1, tested=1, failed=1)],
            },
        )
        e4_confirm.run(ctx)
        findings = ctx.state["e5_findings"]
        self.assertEqual(len(findings), 1, cand.gate_log)
        self.assertEqual(findings[0].title, "CSP com unsafe-inline/unsafe-eval")
        self.assertTrue(findings[0].gate_log["witness"]["pass"])
        self.assertTrue(findings[0].gate_log["reproduces"]["pass"])
        self.assertEqual(ctx.state["coverage_rows"][0].failed, 1)

    def test_witness_without_evidence_file_still_fails_reproduces(self) -> None:
        def ok_http_full(url: str, timeout: int = 20, origin: str | None = None):
            return 200, {}, b"ok"

        cand = Candidate(
            stage="e3",
            title="CSP ausente",
            cwe=["CWE-693"],
            endpoint="https://next.test/",
            confidence="proved",
            severity="medium",
            reachability="exposed",
            evidence={"response_path": os.path.join(self.tmp, "missing.json")},
            witness=Witness(
                kind="http",
                verifier="header_absent",
                request={"method": "GET", "url": "https://next.test/"},
                expect={"header": "content-security-policy"},
                samples=2,
            ),
            proof="witness",
        )
        ctx = types.SimpleNamespace(
            run_id="t-noev",
            asset=Asset(kind="domain", value="next.test"),
            workdir=self.tmp,
            limits=Limits(),
            state={
                "e3": types.SimpleNamespace(candidates=[cand]),
                "http_full": ok_http_full,
                "probe": _probe,
                "coverage_rows": [CoverageRow(cls="headers", applicable=1, tested=1, failed=1)],
            },
        )
        res = e4_confirm.run(ctx)
        self.assertEqual(ctx.state["e5_findings"], [])
        self.assertEqual(res.observations[0].data["dropped_at"], "reproduces")
        self.assertEqual(ctx.state["coverage_rows"][0].failed, 0)

    def test_non_witness_candidate_still_fails_reproduces_on_dynamic_body(self) -> None:
        counter = {"n": 0}

        def dynamic_probe(url: str) -> tuple[int, str]:
            counter["n"] += 1
            return 200, f"dynamic-{counter['n']}"

        cand = Candidate(
            stage="e3",
            title="Achado sem witness",
            cwe=["CWE-200"],
            endpoint="https://next.test/",
            confidence="proved",
            severity="low",
            reachability="exposed",
            evidence={"response_path": self.resp},
            proof="template",
        )
        ctx = types.SimpleNamespace(
            run_id="t-nowit",
            asset=Asset(kind="domain", value="next.test"),
            workdir=self.tmp,
            limits=Limits(),
            state={
                "e3": types.SimpleNamespace(candidates=[cand]),
                "probe": dynamic_probe,
                "coverage_rows": [CoverageRow(cls="headers", applicable=1, tested=1, failed=1)],
            },
        )
        res = e4_confirm.run(ctx)
        self.assertEqual(ctx.state["e5_findings"], [])
        self.assertEqual(res.observations[0].data["dropped_at"], "reproduces")
        self.assertIn("instável", res.observations[0].data["reason"])
        self.assertEqual(ctx.state["coverage_rows"][0].failed, 0)


if __name__ == "__main__":
    unittest.main()
