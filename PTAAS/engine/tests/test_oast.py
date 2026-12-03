"""O cliente OAST: ler o dominio, ler os call-backs sem os contar duas vezes, esperar."""
from __future__ import annotations

import json
import unittest
from unittest import mock

from profanus import netguard, tisme
from profanus.oast import Oast

DOMAIN = "abc123def456ghi789jkl0.oast.fun"
LOG = "[INF] Current interactsh version 1.4.1\n[INF] Listing 1 payload for OOB Testing\n[INF] " + DOMAIN + "\n"


def hit(full_id: str, proto: str = "dns") -> str:
    return json.dumps({"protocol": proto, "unique-id": DOMAIN.split(".")[0],
                       "full-id": full_id, "remote-address": "10.0.0.9",
                       "timestamp": "2026-11-29T00:00:0%dZ" % len(full_id)})


class OastTests(unittest.TestCase):
    def setUp(self) -> None:
        self.saved = (tisme.OFFLINE, tisme.run)
        tisme.OFFLINE = False
        netguard.bind("alvo.test", ["203.0.113.7"], [80, 443])   # passive exige escopo vinculado

    def tearDown(self) -> None:
        tisme.OFFLINE, tisme.run = self.saved
        netguard.unbind()

    def test_start_parses_the_domain_and_stop_is_quiet(self) -> None:
        calls: list[str] = []

        def fake(cmd: str, timeout: int = 60) -> tuple[int, str]:
            calls.append(cmd)
            return 0, LOG if "interactsh" in cmd else ""

        tisme.run = fake                      # type: ignore[assignment]
        o = Oast(poll=1)
        self.assertEqual(o.start(), DOMAIN)
        self.assertTrue(o.alive())
        self.assertTrue(o.url("pf0123").startswith("http://pf0123."))
        o.stop()
        self.assertEqual(len(calls), 2)

    def test_pull_counts_each_interaction_once(self) -> None:
        lines = [hit("pfaaa.abc123def456ghi789jkl0"), hit("pfbbb.abc123def456ghi789jkl0", "http")]
        tisme.run = lambda cmd, timeout=60: (0, LOG if "interactsh" in cmd else "\n".join(lines))  # type: ignore[assignment]
        o = Oast(poll=1)
        o.start()
        self.assertEqual(o.count("pfaaa"), 1)
        self.assertEqual(o.count("pfbbb"), 1)
        self.assertEqual(o.count("pfccc"), 0)
        # segunda leitura das mesmas linhas nao inflaciona (o E4 exige SUBIDA, nao presenca)
        self.assertEqual(o.count("pfaaa"), 1)
        self.assertEqual(len(o.callbacks()), 2)
        self.assertEqual(o.callbacks()[0]["full-id"], "pfaaa.abc123def456ghi789jkl0")

    def test_wait_for_times_out_without_hits(self) -> None:
        tisme.run = lambda cmd, timeout=60: (0, LOG if "interactsh" in cmd else "")  # type: ignore[assignment]
        o = Oast(poll=1)
        o.start()
        self.assertEqual(o.wait_for("pfnada", 1, seconds=0.3), [])

    def test_start_without_network_does_not_raise(self) -> None:
        def boom(cmd: str, timeout: int = 60) -> tuple[int, str]:
            raise OSError("ssh fora do ar")

        tisme.run = boom                      # type: ignore[assignment]
        o = Oast(poll=1)
        self.assertEqual(o.start(), "")
        self.assertFalse(o.alive())
        self.assertTrue(o.errors)


if __name__ == "__main__":
    unittest.main()
