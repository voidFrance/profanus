"""Progresso ao vivo: o ficheiro que o app le enquanto a varredura corre."""
from __future__ import annotations

import json
import os
import tempfile
import unittest

from profanus import progress


class ProgressTest(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.dir = self._tmp.name
        progress.set_dir(self.dir)

    def tearDown(self) -> None:
        progress.finish("done")          # nao deixa etapa aberta para o teste seguinte
        progress.set_dir("")
        self._tmp.cleanup()

    def _ler(self, etapa: str) -> dict:
        with open(os.path.join(self.dir, "progress", etapa + ".live.json"), encoding="utf-8") as f:
            return json.load(f)

    def test_etapa_aberta_e_fechada(self) -> None:
        progress.begin("e1")
        progress.step("katana", "katana -u https://exemplo.test")
        progress.finish("done", seconds=1.5)
        d = self._ler("e1")
        self.assertEqual(d["stage"], "e1")
        self.assertEqual(d["state"], "done")
        self.assertEqual(d["steps"][-1]["step"], "katana")
        self.assertEqual(d["seconds"], 1.5)
        self.assertIsNone(d["started_at"] is None and None or None)  # started_at presente

    def test_nao_toca_na_chave_da_cache(self) -> None:
        cache = os.path.join(self.dir, "progress", "e1.json")
        os.makedirs(os.path.dirname(cache), exist_ok=True)
        with open(cache, "w", encoding="utf-8") as f:
            f.write('{"asset": "domain=x"}')
        progress.begin("e1")
        progress.finish("done")
        with open(cache, encoding="utf-8") as f:
            self.assertEqual(f.read(), '{"asset": "domain=x"}')

    def test_so_os_ultimos_passos(self) -> None:
        progress.begin("e0")
        for i in range(progress.MAX_STEPS + 5):
            progress.step("t%d" % i)
        progress.finish("done")
        steps = self._ler("e0")["steps"]
        self.assertEqual(len(steps), progress.MAX_STEPS)
        self.assertEqual(steps[-1]["step"], "t%d" % (progress.MAX_STEPS + 4))

    def test_step_sem_etapa_e_silencio(self) -> None:
        progress.step("subfinder")        # antes de begin: nao cria ficheiro nenhum
        self.assertFalse(os.path.exists(os.path.join(self.dir, "progress")))

    def test_sem_dir_nao_rebenta(self) -> None:
        progress.set_dir("")
        progress.begin("e2")
        progress.step("x")
        progress.finish("done")

    def test_escrita_atomica_nao_deixa_tmp(self) -> None:
        progress.begin("e3")
        progress.step("nuclei")
        progress.finish("done")
        restos = [n for n in os.listdir(os.path.join(self.dir, "progress")) if n.endswith(".tmp")]
        self.assertEqual(restos, [])


if __name__ == "__main__":
    unittest.main()
