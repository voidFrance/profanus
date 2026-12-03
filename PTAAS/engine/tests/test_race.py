"""F3 — a corrida: a janela e real, a perda e medida, e o controlo e que a torna prova."""
from __future__ import annotations

import os
import sys
import tempfile
import unittest
from unittest import mock

from profanus import race as race_mod
from profanus import witness
from profanus.contract import Asset, Context, Limits
from profanus.stages import e3d_race

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lab4 import Lab4  # noqa: E402


def ctx_of(spec: dict | None = None) -> Context:
    ctx = Context(run_id="lab4", asset=Asset(kind="domain", value="lab4.test"),
                  workdir=tempfile.mkdtemp(prefix="profanus-race-"),
                  limits=Limits(timeout=10, rps=50.0), remote="tisme", state={})
    ctx.state["http_full"] = witness.http_full
    if spec:
        ctx.state["accounts_spec"] = spec
    return ctx


def state_of(lab: Lab4, token: str, of: str) -> int:
    r = witness.fetch({"method": "GET", "url": lab.url("/state", run=token, of=of)},
                       witness.http_full, 10)
    return int((r.get("text") or "0").strip() or 0)


class RaceTests(unittest.TestCase):
    def setUp(self) -> None:
        # lab em 127.0.0.1: o netguard so o deixa passar com a escotilha
        patcher = mock.patch.dict(os.environ, {"PROFANUS_ALLOW_PRIVATE": "1"})
        patcher.start()
        self.addCleanup(patcher.stop)
        self.lab = Lab4()

    def tearDown(self) -> None:
        self.lab.close()

    # --- a sonda ----------------------------------------------------------
    def test_a_janela_e_de_facto_um_pacote(self) -> None:
        url = self.lab.url("/hit", run="w1")
        round_trip_ms = race_mod.rtt(url) * 1000
        fired = race_mod.Burst(url, n=8).fire()
        self.assertEqual(len(fired["sends"]), 8, fired)
        self.assertLess(fired["window"], max(20.0, round_trip_ms / 4),
                        "janela %.2f ms contra rtt %.1f ms" % (fired["window"], round_trip_ms))
        self.assertEqual(fired["applied"], 8, fired["responses"])

    def test_o_lab_perde_incrementos_em_todas_as_corridas(self) -> None:
        for i in range(5):
            token = "p%d" % i
            witness.fetch({"method": "GET", "url": self.lab.url("/reset", run=token)},
                           witness.http_full, 10)
            race_mod.Burst(self.lab.url("/hit", run=token), n=8).fire()
            self.assertLess(state_of(self.lab, token, "hit"), 8,
                            "corrida %d aplicou tudo" % i)

    def test_o_lab_seguro_aplica_todos_os_incrementos(self) -> None:
        race_mod.Burst(self.lab.url("/hit-safe", run="s1"), n=8).fire()
        self.assertEqual(state_of(self.lab, "s1", "safe"), 8)

    # --- a etapa ----------------------------------------------------------
    def test_a_etapa_morde_e_a_prova_reexecuta(self) -> None:
        ctx = ctx_of(self.lab.spec("m1", n=8))
        res = e3d_race.run(ctx)
        self.assertEqual(len(res.candidates), 1, res.errors)
        cand = res.candidates[0]
        self.assertIn("Corrida", cand.title)
        ev = cand.evidence
        self.assertGreater(ev.get("expected") - ev.get("after_n"), 0, ev)
        self.assertIsNotNone(ev.get("window_ms"), ev)
        verdict = witness.verify(cand.witness, witness.http_full, timeout=10)
        self.assertTrue(verdict.ok, verdict.reason)
        self.assertIn("controlo 0/2", verdict.reason)

    def test_a_etapa_cala_se_no_recurso_seguro(self) -> None:
        spec = {"base": self.lab.base, "surface": {"race": [{
            "url": "{base}/hit-safe?run=s2", "method": "POST",
            "state": "{base}/state?run=s2&of=safe", "n": 8, "pat": r"(\d+)"}]}}
        res = e3d_race.run(ctx_of(spec))
        self.assertEqual([c.title for c in res.candidates], [])

    def test_sem_surface_race_a_classe_diz_nao_testado(self) -> None:
        ctx = ctx_of()
        e3d_race.run(ctx)
        rows = {r.cls: r for r in ctx.state["coverage_rows"]}
        self.assertIn("race", rows)
        self.assertIn("N/A", rows["race"].state())
        self.assertIn("surface.race", rows["race"].state())

    def test_o_verificador_esta_registado_ao_importar_o_pacote(self) -> None:
        self.assertIn("race_lost", witness.VERIFIERS)


if __name__ == "__main__":
    unittest.main(verbosity=2)
