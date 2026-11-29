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


if __name__ == "__main__":
    unittest.main()
