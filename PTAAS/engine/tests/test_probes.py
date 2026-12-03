"""F1: cada sonda encontra a falha no lab e cala-se no alvo bom.

O teste que importa e o do fim: `verify` reexecuta o testemunho e o controlo. Se uma
sonda so acerta porque o alvo cospe tudo o que lhe mandam, o controlo apanha-a aqui.
"""
from __future__ import annotations

import sys
import os
import unittest
from unittest import mock

from profanus import probes, witness
from profanus.contract import AttackUnit, Context, Asset, Limits

sys.path.insert(0, __file__.rsplit("/", 1)[0])
from lab import FakeOast, Lab  # noqa: E402


def unit(url: str, param: str, cls: str, flavor: str) -> AttackUnit:
    return AttackUnit(endpoint=url, param=param, cls=cls, flavor=flavor, budget=4)


class ProbeTests(unittest.TestCase):
    lab: Lab

    @classmethod
    def setUpClass(cls) -> None:
        # lab em 127.0.0.1: o netguard so o deixa passar com a escotilha
        patcher = mock.patch.dict(os.environ, {"PROFANUS_ALLOW_PRIVATE": "1"})
        patcher.start()
        cls.addClassCleanup(patcher.stop)
        cls.lab = Lab()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.lab.close()

    def ctx(self) -> Context:
        return Context(run_id="t", asset=Asset(kind="domain", value="lab.test"),
                       workdir="/tmp/profanus-test", limits=Limits(), state={})

    # --- cada classe encontra a sua falha ---------------------------------
    def test_xss_verbatim(self) -> None:
        u = unit(self.lab.url("/xss", q="x"), "q", "xss", "xss")
        cands = probes.probe_xss(self.ctx(), u, None, 10)
        self.assertEqual(len(cands), 1)
        self.assertEqual(cands[0].cwe, ["CWE-79"])
        v = witness.verify(cands[0].witness, timeout=10)
        self.assertTrue(v.ok, v.reason)

    def test_xss_escaped_returns_nothing(self) -> None:
        u = unit(self.lab.url("/xss-escapado", q="x"), "q", "xss", "xss")
        self.assertEqual(probes.probe_xss(self.ctx(), u, None, 10), [])

    def test_sqli_error(self) -> None:
        u = unit(self.lab.url("/sqli", id="1"), "id", "sqli", "sqli_error")
        cands = probes.probe_sqli_error(self.ctx(), u, None, 10)
        self.assertEqual(len(cands), 1)
        v = witness.verify(cands[0].witness, timeout=10)
        self.assertTrue(v.ok, v.reason)

    def test_sqli_bool_and_its_control_mean_something(self) -> None:
        u = unit(self.lab.url("/sqli-bool"), "id", "sqli", "sqli_bool")
        cands = probes.probe_sqli_bool(self.ctx(), u, None, 10)
        self.assertEqual(len(cands), 1)
        v = witness.verify(cands[0].witness, timeout=10)
        self.assertTrue(v.ok, v.reason)
        # o controlo (1=1 vs 2=2, ambos verdadeiros) tem de NAO diferir
        self.assertTrue(v.control_runs and all(not r["ok"] for r in v.control_runs))

    def test_ssti(self) -> None:
        u = unit(self.lab.url("/ssti", name="a"), "name", "ssti", "ssti")
        cands = probes.probe_ssti(self.ctx(), u, None, 10)
        self.assertEqual(len(cands), 1)
        self.assertIn("49", cands[0].payload + cands[0].witness.expect["contains"])
        v = witness.verify(cands[0].witness, timeout=10)
        self.assertTrue(v.ok, v.reason)

    def test_lfi(self) -> None:
        u = unit(self.lab.url("/lfi", file="a.txt"), "file", "lfi", "lfi")
        cands = probes.probe_lfi(self.ctx(), u, None, 10)
        self.assertEqual(len(cands), 1)
        self.assertEqual(cands[0].witness.expect["contains"], "root:x:0:0")
        v = witness.verify(cands[0].witness, timeout=10)
        self.assertTrue(v.ok, v.reason)

    def test_crlf(self) -> None:
        u = unit(self.lab.url("/crlf", u="x"), "u", "crlf", "crlf")
        cands = probes.probe_crlf(self.ctx(), u, None, 10)
        self.assertEqual(len(cands), 1)
        v = witness.verify(cands[0].witness, timeout=10)
        self.assertTrue(v.ok, v.reason)

    def test_ssrf_needs_a_callback(self) -> None:
        oast = FakeOast(self.lab)
        u = unit(self.lab.url("/ssrf", url="http://127.0.0.1/"), "url", "ssrf", "ssrf")
        cands = probes.probe_ssrf(self.ctx(), u, None, 10, oast)
        self.assertEqual(len(cands), 1)
        self.assertTrue(cands[0].oast_token.startswith("pf"))
        v = witness.verify(cands[0].witness, timeout=10, oast=oast)
        self.assertTrue(v.ok, v.reason)

    def test_cmdi(self) -> None:
        oast = FakeOast(self.lab)
        u = unit(self.lab.url("/cmdi", cmd="ls"), "cmd", "cmdi", "cmdi")
        cands = probes.probe_cmdi(self.ctx(), u, None, 10, oast)
        self.assertEqual(len(cands), 1)
        self.assertEqual(cands[0].severity, "critical")
        v = witness.verify(cands[0].witness, timeout=10, oast=oast)
        self.assertTrue(v.ok, v.reason)

    # --- o alvo bom nao produz nada ---------------------------------------
    def test_the_good_target_produces_nothing(self) -> None:
        oast = FakeOast(self.lab)
        for cls, flavor, param in [("xss", "xss", "q"), ("sqli", "sqli_error", "id"),
                                   ("sqli", "sqli_bool", "id"), ("ssti", "ssti", "name"),
                                   ("lfi", "lfi", "file"), ("crlf", "crlf", "u"),
                                   ("ssrf", "ssrf", "url"), ("cmdi", "cmdi", "cmd")]:
            u = unit(self.lab.url("/bom", **{param: "1"}), param, cls, flavor)
            got = probes.run_unit(self.ctx(), u, None, 10, oast)
            self.assertEqual(got, [], cls)

    def test_replay_catches_an_unstable_target(self) -> None:
        """Se o alvo deixa de refletir, o testemunho tem de cair no replay."""
        u = unit(self.lab.url("/xss", q="x"), "q", "xss", "xss")
        cand = probes.probe_xss(self.ctx(), u, None, 10)[0]
        self.assertTrue(witness.verify(cand.witness, timeout=10).ok)

        def sem_reflexo(url, timeout=10, origin=None):           # o alvo mudou
            return 200, {"content-type": "text/html"}, b"<html><body>ok</body></html>"

        v = witness.verify(cand.witness, http=sem_reflexo, timeout=10)
        self.assertFalse(v.ok)
        self.assertEqual(v.verifier, "verbatim")


if __name__ == "__main__":
    unittest.main()
