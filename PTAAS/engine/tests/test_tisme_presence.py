"""A presença de uma ferramenta não pode depender da 1ª linha do `-version`.

Bug medido em 28/11/2026: httpx, dnsx, katana e interactsh-client imprimem um banner cuja
primeira linha é vazia; `version()` devolvia "" e `_have()` lia isso como "missing",
desligando em silêncio o inventário (httpx), a superfície (katana) e o OAST (interactsh).
ffuf e dalfox nem aceitam `-version` (rc != 0) e caíam no mesmo saco.
"""
from __future__ import annotations

import unittest
from unittest import mock

from profanus import tisme


class VersionTest(unittest.TestCase):
    def setUp(self) -> None:
        tisme.disable_offline()

    def test_banner_de_primeira_linha_vazia_conta_como_presente(self) -> None:
        with mock.patch.object(tisme, "run", return_value=(0, "\n\n    __    __\n")):
            v = tisme.version("httpx")
        self.assertNotIn(v, ("", "missing"))   # o contrato: presente != versão legível

    def test_primeira_linha_util_e_devolvida(self) -> None:
        with mock.patch.object(tisme, "run", return_value=(0, "\n[INF] Current Version: v2.17.0\n")):
            self.assertEqual(tisme.version("subfinder"), "[INF] Current Version: v2.17.0")

    def test_ausente_continua_missing(self) -> None:
        with mock.patch.object(tisme, "run", return_value=(1, "")):
            self.assertEqual(tisme.version("nao-existe"), "missing")

    def test_ferramenta_sem_version_mas_presente(self) -> None:
        with mock.patch.object(tisme, "run", return_value=(0, "flag provided but not defined: -version\n")):
            self.assertEqual(tisme.version("ffuf"), "flag provided but not defined: -version")
