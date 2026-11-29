"""Testes do E2. Offline: base de CVEs gravada em fixtures/offline/cve-db.json."""
from __future__ import annotations

import os
import tempfile
import unittest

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


class E2Tests(unittest.TestCase):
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


if __name__ == "__main__":
    unittest.main()
