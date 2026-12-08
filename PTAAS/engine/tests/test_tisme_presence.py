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
            self.assertEqual(tisme.version("ffuf"), "present")

    def test_mapa_de_flags_por_ferramenta(self) -> None:
        expected = {
            "dalfox": "version",
            "ffuf": "-V",
            "gau": "--version",
            "syft": "version",
            "osv-scanner": "--version",
            "sqlmap": "--version",
            "trufflehog": "--version",
            "httpx": "-version",
            "nuclei": "-version",
        }
        for tool, flag in expected.items():
            with self.subTest(tool=tool):
                with mock.patch.object(tisme, "run", return_value=(0, "v1.2.3\n")) as m:
                    self.assertEqual(tisme.version(tool), "v1.2.3")
                cmd = m.call_args[0][0]
                self.assertIn(f"{tool} {flag} 2>&1", cmd)

    def test_remove_codigos_ansi(self) -> None:
        raw = "\n[\x1b[34mINF\x1b[0m] Current Version: v1.12.0\n"
        with mock.patch.object(tisme, "run", return_value=(0, raw)):
            self.assertEqual(tisme.version("httpx"), "[INF] Current Version: v1.12.0")

    def test_filtra_linhas_de_erro_de_flag_e_volta_para_present(self) -> None:
        error_outputs = [
            "Error: unknown shorthand flag: 'v' in -version\nUsage:\n  dalfox [flags]\n",
            "flag provided but not defined: -version\n",
            "unknown shorthand flag: 'v' in -version\n",
            "unknown shorthand flag: 'e' in -ersion\n",
        ]
        for out in error_outputs:
            with self.subTest(out=out):
                with mock.patch.object(tisme, "run", return_value=(0, out)):
                    self.assertEqual(tisme.version("dalfox"), "present")
