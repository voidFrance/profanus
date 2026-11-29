"""Run E0-E5 ponta a ponta, offline, com as fixtures gravadas. Sem rede, sem ssh."""
from __future__ import annotations

import json
import os
import tempfile
import unittest

from profanus import cli, tisme
from profanus.contract import Asset


class OfflinePipelineTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.mkdtemp(prefix="pipeline-")

    def tearDown(self) -> None:
        tisme.disable_offline()

    def test_six_stages_contract_and_evidence(self) -> None:
        res = cli.run(Asset(kind="domain", value="exemplo.pt"), "e0,e1,e2,e3,e4,e5",
                      self.tmp, remote="fixtures")
        self.assertEqual(list(res.stages), ["e0", "e1", "e2", "e3", "e4", "e5"])
        self.assertFalse([e for s in res.stages.values() for e in s.errors])

        run = json.load(open(os.path.join(self.tmp, "run.json"), encoding="utf-8"))
        self.assertEqual(len(run["stages"]), 6)

        manifest = json.load(open(os.path.join(self.tmp, "evidence.json"), encoding="utf-8"))
        self.assertGreaterEqual(manifest["total"], 10)
        for item in manifest["files"]:
            self.assertEqual(len(item["sha256"]), 64)
            self.assertTrue(os.path.exists(item["path"]))
        per_stage = {item["stage"] for item in manifest["files"]}
        self.assertEqual(per_stage, {"e0", "e1", "e2", "e3", "e4", "e5"})

        self.assertTrue(os.path.exists(os.path.join(self.tmp, "report.md")))
        self.assertTrue(os.path.exists(os.path.join(self.tmp, "report.sarif")))
        cves = {c for f in res.findings for c in f.cve}
        self.assertIn("CVE-2021-23017", cves)


if __name__ == "__main__":
    unittest.main()
