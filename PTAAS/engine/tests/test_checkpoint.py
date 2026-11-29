"""F3 — o run deep tem de ser retomavel.

A prova nao e "grava um ficheiro": e que a segunda corrida NAO volte a gastar as etapas que
a primeira ja pagou. Por isso o teste conta as chamadas a `cli._load` — sem isso, um
"resume" que reexecuta tudo passava por verde.

Limite honesto: so se reaproveita o PREFIXO feito. Se o E3 acabou e o E4 nao, o E4 volta
a correr (e os achados que vivem de um call-back OAST — ssrf, cmdi, DOM XSS — precisam de
uma sessao nova, porque o dominio interactsh da corrida anterior ja morreu).
"""
from __future__ import annotations

import os
import tempfile
import unittest
from unittest import mock

from profanus import cli
from profanus.contract import Asset


class CheckpointTests(unittest.TestCase):
    def setUp(self) -> None:
        self.out = tempfile.mkdtemp(prefix="profanus-ckpt-")
        self.asset = Asset(kind="domain", value="exemplo.pt")

    def _run(self, stages: str, resume: bool, calls: list[str]):
        real = cli._load

        def counting(stage: str):
            calls.append(stage)
            return real(stage)

        with mock.patch.object(cli, "_load", counting):
            return cli.run(self.asset, stages, self.out, remote="offline", resume=resume)

    def test_a_segunda_corrida_nao_repete_o_que_ja_foi_feito(self) -> None:
        primeira: list[str] = []
        self._run("e0,e1", False, primeira)
        self.assertEqual(primeira, ["e0", "e1"])

        segunda: list[str] = []
        run = self._run("e0,e1", True, segunda)
        self.assertEqual(segunda, [], "o resume voltou a correr etapas ja feitas: " + str(segunda))
        self.assertEqual(sorted(run.stages), ["e0", "e1"])

    def test_um_buraco_corta_a_reaproveitacao(self) -> None:
        self._run("e0,e1", False, [])
        terceira: list[str] = []
        # e2 nao estava no run anterior: a partir dele tudo corre outra vez
        self._run("e0,e1,e2", True, terceira)
        self.assertEqual(terceira, ["e2"])

    def test_outro_alvo_nao_reaproveita_nada(self) -> None:
        self._run("e0", False, [])
        calls: list[str] = []
        real = cli._load

        def counting(stage: str):
            calls.append(stage)
            return real(stage)

        outro = Asset(kind="domain", value="outro.pt")
        with mock.patch.object(cli, "_load", counting):
            cli.run(outro, "e0", self.out, remote="offline", resume=True)
        self.assertEqual(calls, ["e0"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
