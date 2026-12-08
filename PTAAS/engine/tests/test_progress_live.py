"""Testes do progresso ao vivo e da extração de ferramentas em tisme._note_step."""
from __future__ import annotations

import json
import os
import tempfile
import unittest

from profanus import progress, tisme


class TestProgressLive(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self._old_dir = progress._DIR
        self._old_stage = progress._STAGE
        self._old_steps = list(progress._STEPS)
        progress.set_dir(self._tmp.name)

    def tearDown(self):
        with progress._LOCK:
            progress._DIR = self._old_dir
            progress._STAGE = self._old_stage
            progress._STEPS = self._old_steps
        self._tmp.cleanup()

    def _read_live(self, stage: str) -> dict:
        path = os.path.join(self._tmp.name, "progress", f"{stage}.live.json")
        with open(path, encoding="utf-8") as fh:
            return json.load(fh)

    def test_note_step_extracts_real_tool_from_pipeline(self):
        progress.begin("e0")
        tisme._note_step("printf '%s' 'a.com' | dnsx -a -resp -silent")
        data = self._read_live("e0")
        self.assertEqual([s["step"] for s in data["steps"]], ["dnsx"])
        self.assertNotIn("printf", [s["step"] for s in data["steps"]])

    def test_note_step_ignores_version_presence_probe(self):
        progress.begin("e0")
        tisme._note_step("command -v httpx >/dev/null && { httpx -version 2>&1 || true; }")
        tisme._note_step("command -v nuclei >/dev/null")
        data = self._read_live("e0")
        self.assertEqual(data["steps"], [])

    def test_note_step_handles_wrappers_and_pure_plumbing(self):
        progress.begin("e1")
        tisme._note_step("timeout 60 /usr/local/bin/nuclei -u https://a.com | head -n 5")
        tisme._note_step("echo foo | grep bar | wc -l")
        data = self._read_live("e1")
        self.assertEqual([s["step"] for s in data["steps"]], ["nuclei"])

    def test_finish_writes_finished_at_and_preserves_max_steps(self):
        self.assertEqual(progress.MAX_STEPS, 80)
        progress.begin("e3")
        for i in range(progress.MAX_STEPS + 15):
            progress.step(f"s{i}", f"detalhe {i}")
        progress.finish("done")
        data = self._read_live("e3")
        self.assertEqual(data["state"], "done")
        self.assertIn("finished_at", data)
        self.assertRegex(data["finished_at"], r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$")
        self.assertEqual(len(data["steps"]), progress.MAX_STEPS)
        self.assertEqual(data["steps"][0]["step"], "s15")
        self.assertEqual(data["steps"][-1]["step"], f"s{progress.MAX_STEPS + 14}")


if __name__ == "__main__":
    unittest.main()
