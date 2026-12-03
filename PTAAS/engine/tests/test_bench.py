"""F4 — o portão de CI das métricas: precision/recall medidos nos labs não podem regredir.

O bench.json é a medida; o baseline.json é o contrato. Subir o baseline é uma decisão à mão
(com uma razão), e é isso que impede um merge de piorar o motor em silêncio.
"""
from __future__ import annotations

import json
import os
import unittest
from unittest import mock

from profanus import bench

HERE = os.path.dirname(os.path.abspath(__file__))
BASELINE = os.path.join(HERE, "corpus", "baseline.json")


def baseline() -> dict:
    try:
        with open(BASELINE, encoding="utf-8") as fh:
            return json.load(fh)
    except (OSError, ValueError):
        return {}


class BenchTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        # Os labs vivem em 127.0.0.1: sem a escotilha do netguard cada sonda era bloqueada e o
        # bench esperava o timeout do OAST em cada uma (parecia pendurado).
        patcher = mock.patch.dict(os.environ, {"PROFANUS_ALLOW_PRIVATE": "1"})
        patcher.start()
        cls.addClassCleanup(patcher.stop)
        cls.result = bench.run(bench.targets())

    def test_every_planted_flaw_is_found(self) -> None:
        """Recall: nos dois labs, cada classe plantada tem de aparecer. Este número não desce."""
        want = baseline().get("bench_recall_min")
        got = self.result["totals"]["recall"]
        self.assertIsNotNone(got, "recall n/d: o bench não correu")
        if want is not None:
            self.assertGreaterEqual(got, float(want), "recall caiu: " + str(got))
        # e o mínimo do plano: nenhuma classe plantada pode ficar sem achado
        missing = [r["target"] + ":" + ",".join(r.get("fn_classes") or [])
                   for r in self.result["targets"] if r.get("fn")]
        self.assertEqual(missing, [], "falsos negativos: " + str(missing))

    def test_precision_does_not_drop(self) -> None:
        want = baseline().get("bench_precision_min")
        got = self.result["totals"]["precision"]
        self.assertIsNotNone(got, "precision n/d: o bench não correu")
        if want is not None:
            self.assertGreaterEqual(got, float(want), "precision caiu: " + str(got))

    def test_no_finding_without_witness(self) -> None:
        """O critério do plano: 100% dos achados com testemunho reexecutado."""
        sem = [r["target"] + ":" + t for r in self.result["targets"]
               for t in (r.get("no_witness") or [])]
        self.assertEqual(sem, [], "achado promovido sem testemunho: " + str(sem))
        self.assertIn("totals", self.result)

    def test_bench_json_is_written(self) -> None:
        path = self.result.get("bench_json") or ""
        self.assertTrue(path and os.path.exists(path), path)
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh)
        self.assertIn("by_class", data)
        self.assertIn("totals", data)

    def test_hardened_lab_is_clean(self) -> None:
        """A app curada não pode produzir um achado — é o /bom do F2, agora medido."""
        row = next((r for r in self.result["targets"] if r.get("target") == "lab2-hardened"), None)
        self.assertIsNotNone(row)
        self.assertEqual(row.get("fp"), 0, "falsos positivos na app curada: " + str(row.get("fp_titles")))


if __name__ == "__main__":
    unittest.main()
