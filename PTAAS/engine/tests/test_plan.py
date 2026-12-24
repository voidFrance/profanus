"""Testes do plano E1.5: o que foi descoberto vira trabalho, com orçamento e cobertura."""
from __future__ import annotations

import types
import unittest

from profanus import plan
from profanus.contract import Limits, Observation


def ep(url: str, params: list[str], source: str = "katana") -> Observation:
    return Observation(stage="e1", tool=source, target=url, kind="endpoint",
                       data={"url": url, "params": params, "source": source})


class BuildTests(unittest.TestCase):
    def ctx(self, profile: str = "standard", units_max: int = 0):
        return types.SimpleNamespace(limits=Limits(profile=profile, units_max=units_max))

    def test_config_units_per_host_and_param_units(self) -> None:
        units = plan.build(self.ctx(), ["https://a.test"], [
            ep("https://a.test/s?q=1", ["q"]),
            ep("https://a.test/go?next=/x", ["next"]),
        ])
        kinds = [u.cls for u in units]
        self.assertEqual(kinds.count("headers"), 1)
        self.assertEqual(kinds.count("cors"), 1)
        self.assertEqual(kinds.count("cookies"), 1)
        self.assertEqual(kinds.count("reflect"), 2)
        self.assertEqual(kinds.count("redirect"), 1)      # só o 'next', não o 'q'
        red = [u for u in units if u.cls == "redirect"][0]
        self.assertEqual(red.param, "next")
        self.assertGreater(red.score, 0.5)

    def test_redirect_hints(self) -> None:
        for name in ("url", "next", "redirect_uri", "return", "dest", "callback"):
            self.assertTrue(plan.redirect_param(name), name)
        for name in ("q", "id", "page", "lang", "email"):
            self.assertFalse(plan.redirect_param(name), name)

    def test_endpoint_budget_cuts_the_tail(self) -> None:
        eps = [ep("https://a.test/p%d?x=1&y=2" % i, ["x", "y"]) for i in range(50)]
        units = plan.build(self.ctx("quick"), ["https://a.test"], eps)
        reflect = [u for u in units if u.cls == "reflect"]
        self.assertLessEqual(len(reflect), 30 * 2)
        self.assertEqual(len(reflect), 40)                 # o tecto do perfil 'quick'

    def test_units_max_overrides_profile(self) -> None:
        eps = [ep("https://a.test/p%d?x=1" % i, ["x"]) for i in range(10)]
        units = plan.build(self.ctx("deep", units_max=8), ["https://a.test"], eps)
        groups = ("headers", "cors", "cookies")
        self.assertEqual(len([u for u in units if u.cls not in groups]), 8)
        # F1: o orcamento reparte-se pelas classes em vez de gastar tudo em reflect
        self.assertGreaterEqual(len({u.cls for u in units if u.cls not in groups}), 6)

    def test_endpoints_without_params_are_not_attacked(self) -> None:
        units = plan.build(self.ctx(), ["https://a.test"], [ep("https://a.test/", [])])
        self.assertEqual([u for u in units if u.cls == "reflect"], [])

    def test_avulso_keeps_only_witnessed_classes(self) -> None:
        units = plan.build(self.ctx("avulso"), ["https://a.test"], [
            ep("https://a.test/s?q=1", ["q"]),
            ep("https://a.test/go?next=/x", ["next"]),
            ep("https://a.test/f?file=a", ["file"]),
            ep("https://a.test/u?url=http://x", ["url"]),
        ])
        kinds = {u.cls for u in units}
        self.assertTrue(kinds.isdisjoint({"headers", "cors", "cookies", "reflect", "ssti", "cmdi", "crlf"}))
        self.assertTrue({"redirect", "xss", "sqli", "lfi", "ssrf"} <= kinds)
        flavors = {u.flavor for u in units}
        self.assertNotIn("sqli_bool", flavors)
        self.assertNotIn("sqli_time", flavors)
        self.assertLessEqual(len([u for u in units if u.cls == "xss"]), 6)


class CoverageRowsTests(unittest.TestCase):
    def test_untested_classes_are_na_not_pass(self) -> None:
        rows = plan.rows([], {"headers": 0}, {})
        by = {r.cls: r for r in rows}
        self.assertEqual(by["headers"].state(), "Não testado")
        # F1 e F2 ja implementadas: sem unidades, 'Nao testado' (nao 'N/A'). As classes de
        # fases que ainda nao existem continuam a dizer N/A e por que (F3: browser).
        self.assertEqual(by["xss"].state(), "Não testado")
        self.assertEqual(by["idor"].state(), "Não testado")
        self.assertIn("N/A", by["domxss"].state())
        self.assertIn("F3", by["domxss"].state())
        tested = plan.rows([], {"headers": 2}, {"headers": 1})
        self.assertEqual({r.cls: r for r in tested}["headers"].state(), "Testado")

    def test_applicable_counts_units(self) -> None:
        units = plan.build(types.SimpleNamespace(limits=Limits()), ["https://a.test"],
                           [ep("https://a.test/s?q=1", ["q"])])
        rows = {r.cls: r for r in plan.rows(units, {"reflect": 1}, {})}
        self.assertEqual(rows["reflect"].applicable, 1)
        self.assertEqual(rows["reflect"].tested, 1)
        self.assertEqual(rows["headers"].applicable, 1)

    def test_avulso_coverage_says_out_of_this_test(self) -> None:
        rows = {r.cls: r for r in plan.rows([], {}, {}, profile="avulso")}
        self.assertEqual(rows["headers"].state(), "N/A: fora deste teste")
        self.assertEqual(rows["cors"].state(), "N/A: fora deste teste")
        self.assertEqual(rows["cookies"].state(), "N/A: fora deste teste")
        self.assertEqual(rows["idor"].state(), "N/A: fora deste teste")
        self.assertEqual(rows["xss"].state(), "Não testado")


if __name__ == "__main__":
    unittest.main()
