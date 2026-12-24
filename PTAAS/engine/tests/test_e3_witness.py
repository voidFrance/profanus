"""E3 -> E4 com testemunho: o achado vive do replay, nao do que a ferramenta disse.

O teste que morde: os mesmos candidatos, o alvo muda de comportamento, o achado cai no E4.
"""
from __future__ import annotations

import json
import os
import tempfile
import unittest
import urllib.parse

from profanus.contract import Asset, Context, Limits, Observation, StageResult
from profanus.stages import e3_classes, e4_confirm, e5_report


class Alvo:
    """Servidor de mentira: reflecte `q`, redirecciona `next`, cabecalhos fracos."""

    def __init__(self, redirect_to_evil: bool = True, reflect: bool = True) -> None:
        self.redirect_to_evil = redirect_to_evil
        self.reflect = reflect
        self.calls: list[str] = []

    def http_full(self, url: str, timeout: int = 20, origin: str | None = None):
        self.calls.append(url)
        parts = urllib.parse.urlsplit(url)
        q = urllib.parse.parse_qs(parts.query)
        if parts.path == "/go":
            nxt = (q.get("next") or [""])[0]
            if self.redirect_to_evil and "evil.example" in nxt:
                return 302, {"location": "https://evil.example/profanus"}, b""
            return 302, {"location": "/home"}, b""
        if parts.path == "/search":
            body = "resultados: " + (q.get("q") or [""])[0] if self.reflect else "resultados"
            return 200, {"content-type": "text/html"}, body.encode()
        if parts.path == "/":
            return 200, {"content-type": "text/html", "server": "nginx"}, b"<html>ok</html>"
        return 404, {}, b"nao existe"


def build_ctx(alvo: Alvo) -> Context:
    ctx = Context(run_id="tw", asset=Asset(kind="domain", value="w.test"),
                  workdir=tempfile.mkdtemp(prefix="e3w-"), limits=Limits(profile="quick"))
    ctx.state["e0"] = StageResult(stage="e0", observations=[
        Observation(stage="e0", tool="httpx", target="w.test", kind="host", data={"host": "w.test"})])
    ctx.state["e1"] = StageResult(stage="e1", observations=[
        Observation(stage="e1", tool="katana", target="https://w.test/search?q=1", kind="endpoint",
                    data={"url": "https://w.test/search?q=1", "params": ["q"], "source": "katana"}),
        Observation(stage="e1", tool="katana", target="https://w.test/go?next=/x", kind="endpoint",
                    data={"url": "https://w.test/go?next=/x", "params": ["next"], "source": "katana"}),
    ])
    ctx.state["http_full"] = alvo.http_full
    return ctx


class E3WitnessTests(unittest.TestCase):
    def setUp(self) -> None:
        self.alvo = Alvo()
        self.ctx = build_ctx(self.alvo)
        self.res = e3_classes.run(self.ctx)

    def test_every_config_candidate_carries_a_witness(self) -> None:
        self.assertEqual(self.res.errors, [])
        self.assertTrue(self.res.candidates)
        for c in self.res.candidates:
            self.assertIsNotNone(c.witness, c.title)
            self.assertEqual(c.proof, "witness", c.title)
            self.assertTrue(c.witness.request.get("url"), c.title)

    def test_reflection_is_a_signal_not_a_finding(self) -> None:
        sig = [o for o in self.res.observations if o.tool == "reflect"]
        self.assertEqual(len(sig), 2)            # q e next: um pedido barato por parametro
        by = {o.data["param"]: o.data for o in sig}
        self.assertTrue(by["q"]["raw"])
        self.assertEqual(by["q"]["cls"], "reflect")

    def test_open_redirect_is_found_with_control(self) -> None:
        red = [c for c in self.res.candidates if c.title.startswith("Open redirect")]
        self.assertEqual(len(red), 1)
        w = red[0].witness
        self.assertEqual(w.verifier, "location_host")
        self.assertIsNotNone(w.control)
        self.assertIn("evil.example", w.request["url"])

    def test_plan_evidence_and_coverage_rows(self) -> None:
        plan_ev = [e for e in self.res.evidence if e["file"] == "e3-plan.jsonl"]
        self.assertEqual(len(plan_ev), 1)
        rows = {r.cls: r for r in self.ctx.state["coverage_rows"]}
        self.assertEqual(rows["reflect"].tested, 2)
        self.assertEqual(rows["redirect"].tested, 1)
        self.assertEqual(rows["redirect"].failed, 1)
        # F2 e outra etapa (E3b): aqui a linha existe e diz 'Nao testado', nunca 'Passou'.
        self.assertEqual(rows["idor"].state(), "Não testado")


class ReplayDecidesTests(unittest.TestCase):
    """O mesmo achado, o alvo muda, o E4 derruba-o. E o que separa prova de opiniao."""

    def _findings(self, alvo_e3: Alvo, alvo_e4: Alvo):
        ctx = build_ctx(alvo_e3)
        res3 = e3_classes.run(ctx)
        ctx.state["e3"] = res3
        ctx.state["http_full"] = alvo_e4.http_full
        e4_confirm.run(ctx)
        return ctx, res3

    def test_redirect_survives_when_replay_reproduces(self) -> None:
        ctx, _ = self._findings(Alvo(), Alvo())
        titles = [f.title for f in ctx.state["e5_findings"]]
        self.assertIn("Open redirect: next", titles)
        f = [x for x in ctx.state["e5_findings"] if x.title == "Open redirect: next"][0]
        self.assertTrue(f.verdict.ok)
        self.assertEqual(f.verdict.samples, 2)

    def test_redirect_is_dropped_when_the_target_stops_redirecting(self) -> None:
        ctx, res3 = self._findings(Alvo(redirect_to_evil=True), Alvo(redirect_to_evil=False))
        self.assertTrue([c for c in res3.candidates if c.title.startswith("Open redirect")])
        self.assertNotIn("Open redirect: next", [f.title for f in ctx.state["e5_findings"]])
        dropped = {o.data["title"]: o.data for o in e4_confirm.run(ctx).observations}
        self.assertEqual(dropped["Open redirect: next"]["dropped_at"], "witness")

    def test_report_shows_the_witness_command_and_the_matrix(self) -> None:
        ctx, _ = self._findings(Alvo(), Alvo())
        ctx.state["e4"] = StageResult(stage="e4")
        e5_report.run(ctx)
        md = open(os.path.join(ctx.workdir, "report.md"), encoding="utf-8").read()
        self.assertIn("**Prova:** testemunho reexecutado 2x", md)
        self.assertIn("curl -sS -D- -X GET", md)
        self.assertIn("evil.example", md)
        self.assertIn("| redirect |", md)
        self.assertIn("N/A: fase F1", md)
        self.assertNotIn("Reprodutibilidade 2/2 sem prova", md)


class AvulsoTests(unittest.TestCase):
    """Uma rodada curta: prova o que morde e cala a higiene, mesmo com o alvo fraco."""

    def test_weak_headers_and_wildcard_cors_stay_out(self) -> None:
        def http_full(url, timeout=20, origin=None, **_kw):
            parts = urllib.parse.urlsplit(url)
            q = urllib.parse.parse_qs(parts.query)
            headers = {"content-type": "text/html", "set-cookie": "sid=1"}
            if origin:
                headers["access-control-allow-origin"] = "*"
                headers["access-control-allow-credentials"] = "true"
            if parts.path == "/go":
                nxt = (q.get("next") or [""])[0]
                if "evil.example" in nxt:
                    return 302, {"location": "https://evil.example/p"}, b""
                return 302, {"location": "/home"}, b""
            if parts.path == "/search":
                body = "<html>" + (q.get("q") or [""])[0] + "</html>"
                return 200, headers, body.encode()
            return 200, headers, b"<html>ok</html>"

        ctx = build_ctx(Alvo())
        ctx.limits = Limits(profile="avulso")
        ctx.state["http_full"] = http_full
        res = e3_classes.run(ctx)
        titles = [c.title for c in res.candidates]
        self.assertEqual(res.errors, [])
        self.assertFalse(any("CSP" in t or "HttpOnly" in t or "CORS" in t or "HSTS" in t for t in titles))
        self.assertEqual([t for t in titles if t.startswith("Open redirect")], ["Open redirect: next"])
        self.assertIn("XSS refletido (param q)", titles)
        rows = {r.cls: r for r in ctx.state["coverage_rows"]}
        self.assertEqual(rows["headers"].state(), "N/A: fora deste teste")
        self.assertEqual(rows["cookies"].state(), "N/A: fora deste teste")
        self.assertEqual(rows["cors"].state(), "N/A: fora deste teste")

    def test_version_cve_and_agent_stay_out(self) -> None:
        from profanus.stages import e2_cve, e3e_agent

        ctx = Context(run_id="av", asset=Asset(kind="domain", value="w.test"),
                      workdir=tempfile.mkdtemp(prefix="e2a-"), limits=Limits(profile="avulso"))
        ctx.state["e0"] = StageResult(stage="e0", observations=[
            Observation(stage="e0", tool="httpx", target="w.test", kind="component",
                        data={"name": "nginx", "version": "1.18.0", "host": "w.test"})])
        res = e2_cve.run(ctx)
        self.assertEqual(res.candidates, [])
        self.assertIn("fora deste teste", res.coverage[0].note)

        class Boom:
            def __getattr__(self, _name):
                raise AssertionError("avulso chamou o modelo")

        ctx.state["llm"] = Boom()
        ctx.state["http_full"] = lambda *a, **k: (200, {}, b"")
        agent = e3e_agent.run(ctx)
        self.assertEqual(agent.candidates, [])
        self.assertIn("fora deste teste", agent.coverage[0].note)


if __name__ == "__main__":
    unittest.main()
