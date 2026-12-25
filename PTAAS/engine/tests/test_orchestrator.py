"""Orquestrador por IA: o modelo escolhe ações, o motor executa e o E4 julga."""
from __future__ import annotations

import json
import os
import tempfile
import unittest
from unittest import mock

from profanus import agent, cli, tisme
from profanus.contract import Asset, Candidate, Context, Limits, StageResult, Witness
from profanus.stages import e4_confirm
from profanus.orchestrator import _propose
from profanus.run_graph import RunGraph


def act(tool: str, args: dict | None = None) -> str:
    return json.dumps({"thought": "teste", "tool": tool, "args": args or {}})


class OrchestratorTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.mkdtemp(prefix="agent-run-")

    def tearDown(self) -> None:
        tisme.disable_offline()

    def test_agente_escolhe_etapas_e_fecha_com_e4_e5(self) -> None:
        llm = agent.ScriptedLLM([
            act("stage.run", {"stage": "e0"}),
            act("stage.run", {"stage": "e1"}),
            act("kb.query", {"q": "CVE-2021-23017", "depth": 1}),
            act("stage.run", {"stage": "e2"}),
            act("stage.run", {"stage": "e3"}),
            act("done", {"reason": "superfície coberta"}),
        ])
        res = cli.run(Asset(kind="domain", value="exemplo.pt"),
                      "e0,e1,e2,e3,e4,e5", self.tmp, remote="fixtures",
                      orchestrator="agent", llm=llm)
        self.assertEqual(set(res.stages), {"e0", "e1", "e2", "e3", "e4", "e5"})
        self.assertFalse([e for s in res.stages.values() for e in s.errors])
        self.assertTrue(os.path.exists(os.path.join(self.tmp, "report.md")))
        self.assertTrue(os.path.exists(os.path.join(self.tmp, "report.json")))
        self.assertTrue(os.path.exists(os.path.join(self.tmp, "run-graph.json")))
        self.assertTrue(os.path.exists(os.path.join(self.tmp, "actions.jsonl")))
        with open(os.path.join(self.tmp, "run-graph.json"), encoding="utf-8") as fh:
            graph = json.load(fh)
        self.assertTrue(any(n.get("kind") == "kb-query" for n in graph["nodes"]))
        with open(os.path.join(self.tmp, "actions.jsonl"), encoding="utf-8") as fh:
            actions = [json.loads(line) for line in fh if line.strip()]
        self.assertTrue(any(a["tool"] == "kb.query" for a in actions))
        self.assertTrue(any(a["tool"] == "stage.run" for a in actions))

    def test_acao_repetida_para_sem_loop(self) -> None:
        llm = agent.ScriptedLLM([
            act("stage.run", {"stage": "e0"}),
            act("stage.run", {"stage": "e0", "argumento": "ignorado"}),
        ])
        res = cli.run(Asset(kind="domain", value="exemplo.pt"), "e0,e4,e5", self.tmp,
                      remote="fixtures", orchestrator="agent", llm=llm)
        self.assertIn("e4", res.stages)
        self.assertIn("e5", res.stages)
        with open(os.path.join(self.tmp, "run-graph.json"), encoding="utf-8") as fh:
            graph = json.load(fh)
        stop = [n for n in graph["nodes"] if n.get("kind") == "stop"]
        self.assertTrue(any("sem progresso" in str(n.get("reason")) for n in stop))

    def test_proposta_sem_prova_e_descartada_pelo_e4(self) -> None:
        ctx = Context(run_id="t", asset=Asset(kind="domain", value="x.test"),
                      workdir=self.tmp, limits=Limits())
        ctx.state["http_full"] = lambda url, timeout=20, origin=None: (200, {}, b"sem o marcador")
        witness = {
            "request": {"method": "GET", "url": "http://x.test/a"},
            "expect": {"contains": "ok", "status": 200},
            "control": {"request": {"method": "GET", "url": "http://x.test/b"},
                        "expect": {"contains": "ok", "status": 200}},
        }
        results = {"e3e": StageResult(stage="e3e")}
        graph = RunGraph("t", asset="x.test")
        out = _propose(ctx, {"title": "achado forjado", "endpoint": "http://x.test/a",
                             "cwe": ["CWE-79"], "severity": "high", "witness": witness},
                       results, graph)
        self.assertTrue(out["ok"])
        ctx.state["e3e"] = results["e3e"]
        e4_confirm.run(ctx)
        self.assertEqual(ctx.state["e5_findings"], [])

    def test_parse_action_rejeita_ferramenta_desconhecida(self) -> None:
        from profanus.orchestrator import parse_action
        action, why = parse_action('{"tool": "shell", "args": {}}')
        self.assertIsNone(action)
        self.assertIn("ferramenta desconhecida", why)

    def test_cli_aceita_orquestrador_agent(self) -> None:
        llm = agent.ScriptedLLM([act("stage.run", {"stage": "e0"}), act("done")])
        env = {"PROFANUS_ENGINE_REQUIRE_SCOPE": "0"}
        with mock.patch.dict(os.environ, env, clear=False), \
                mock.patch.object(agent, "default_llm", return_value=llm):
            rc = cli.main(["run", "--offline", "--asset", "domain=exemplo.pt",
                           "--orchestrator", "agent", "--out", self.tmp,
                           "--run-minutes", "1"])
        self.assertEqual(rc, 0)
        self.assertTrue(os.path.exists(os.path.join(self.tmp, "run.json")))

    def test_cli_sem_llm_devolve_erro_de_uso(self) -> None:
        env = {"PROFANUS_ENGINE_REQUIRE_SCOPE": "0"}
        with mock.patch.dict(os.environ, env, clear=False), \
                mock.patch.object(agent, "default_llm", return_value=None):
            rc = cli.main(["run", "--offline", "--asset", "domain=exemplo.pt",
                           "--orchestrator", "agent", "--out", self.tmp])
        self.assertEqual(rc, cli.EXIT_USAGE)

    def test_proposta_fora_do_escopo_e_recusada(self) -> None:
        from profanus.orchestrator import _propose
        ctx = Context(run_id="t", asset=Asset(kind="domain", value="x.test"),
                      workdir=self.tmp, limits=Limits())
        ctx.state["scope"] = {"host": "x.test", "methods": ["GET"], "exclusions": ["/admin"]}
        witness = {
            "request": {"method": "GET", "url": "https://x.test/admin"},
            "expect": {"contains": "ok", "status": 200},
            "control": {"request": {"method": "GET", "url": "https://x.test/ok"},
                        "expect": {"contains": "ok", "status": 200}},
        }
        results: dict = {}
        out = _propose(ctx, {"title": "admin", "endpoint": "https://x.test/admin",
                             "cwe": ["CWE-284"], "witness": witness}, results,
                       RunGraph("t", asset="x.test"))
        self.assertFalse(out["ok"])
        self.assertIn("scope", out["error"])
        self.assertEqual(results, {})

    def test_controle_fora_do_escopo_e_recusado(self) -> None:
        from profanus.orchestrator import _propose
        ctx = Context(run_id="t", asset=Asset(kind="domain", value="x.test"),
                      workdir=self.tmp, limits=Limits())
        ctx.state["scope"] = {"host": "x.test", "methods": ["GET"], "exclusions": ["/admin"]}
        witness = {
            "request": {"method": "GET", "url": "https://x.test/ok"},
            "expect": {"contains": "ok", "status": 200},
            "control": {"request": {"method": "GET", "url": "https://x.test/admin"},
                        "expect": {"contains": "ok", "status": 200}},
        }
        results: dict = {}
        out = _propose(ctx, {"title": "controle", "endpoint": "https://x.test/ok",
                             "cwe": ["CWE-79"], "witness": witness}, results,
                       RunGraph("t", asset="x.test"))
        self.assertFalse(out["ok"])
        self.assertIn("control", out["error"])

    def test_proposta_com_argumentos_malformados_nao_derruba_o_run(self) -> None:
        from profanus.orchestrator import _kb_tool, _propose
        kb = mock.Mock()
        self.assertFalse(_kb_tool(kb, {"q": "x", "depth": "deep"})["ok"])
        ctx = Context(run_id="t", asset=Asset(kind="domain", value="x.test"),
                      workdir=self.tmp, limits=Limits())
        results: dict = {}
        graph = RunGraph("t", asset="x.test")
        self.assertFalse(_propose(ctx, {"title": "x", "cwe": 7}, results, graph)["ok"])
        self.assertFalse(_propose(ctx, {"title": "x", "witness": {"request": []}},
                                  results, graph)["ok"])

    def test_evidencia_da_proposta_e_redigida(self) -> None:
        from profanus.orchestrator import _propose
        ctx = Context(run_id="t", asset=Asset(kind="domain", value="x.test"),
                      workdir=self.tmp, limits=Limits())
        witness = {
            "request": {"method": "GET", "url": "https://x.test/a?token=segredo",
                        "headers": {"Authorization": "Bearer supersecreto", "Cookie": "sid=abc"}},
            "expect": {"contains": "ok", "status": 200},
            "control": {"request": {"method": "GET", "url": "https://x.test/b"},
                        "expect": {"contains": "ok", "status": 200}},
        }
        results: dict = {}
        out = _propose(ctx, {"title": "x", "endpoint": "https://x.test/a?token=segredo",
                             "cwe": ["CWE-79"], "witness": witness}, results,
                       RunGraph("t", asset="x.test"))
        self.assertTrue(out["ok"])
        path = results["e3e"].candidates[0].evidence["path"]
        with open(path, encoding="utf-8") as fh:
            text = fh.read()
        self.assertNotIn("supersecreto", text)
        self.assertNotIn("sid=abc", text)
        self.assertNotIn("token=segredo", text)

    def test_e4_recusa_controle_compare_fora_do_escopo_sem_rede(self) -> None:
        chamadas = []
        ctx = Context(run_id="t", asset=Asset(kind="domain", value="x.test"),
                      workdir=self.tmp, limits=Limits())
        ctx.state["scope"] = {"host": "x.test", "methods": ["GET"], "exclusions": ["/admin"]}
        ctx.state["http_full"] = lambda *a, **k: chamadas.append(a) or (200, {}, b"ok")
        wit = Witness(kind="http", verifier="body_contains",
                      request={"method": "GET", "url": "https://x.test/ok"},
                      expect={"contains": "ok"},
                      control={"request": {"method": "GET", "url": "https://x.test/ok"},
                               "expect": {"contains": "ok"},
                               "compare": {"request": {"method": "GET", "url": "https://x.test/admin"}}})
        cand = Candidate(stage="e3e", title="fora", endpoint="https://x.test/ok",
                         confidence="proved", reachability="proved", witness=wit, proof="witness")
        ctx.state["e3e"] = StageResult(stage="e3e", candidates=[cand])
        res = e4_confirm.run(ctx)
        self.assertEqual(ctx.state["e5_findings"], [])
        self.assertEqual(chamadas, [])
        dropped = [o.data.get("dropped_at") for o in res.observations]
        self.assertIn("scope", dropped)

    def test_resume_com_agent_e_recusado(self) -> None:
        with self.assertRaises(ValueError):
            cli.run(Asset(kind="domain", value="exemplo.pt"), "e0,e1,e2,e3,e4,e5",
                    self.tmp, remote="fixtures", orchestrator="agent", resume=True)

    def test_proposta_post_e_aceita_com_scope_post(self) -> None:
        from profanus.orchestrator import _propose
        ctx = Context(run_id="t", asset=Asset(kind="domain", value="x.test"),
                      workdir=self.tmp, limits=Limits())
        ctx.state["scope"] = {"host": "x.test", "methods": ["POST"], "exclusions": []}
        witness = {
            "request": {"method": "POST", "url": "https://x.test/api"},
            "expect": {"contains": "ok", "status": 200},
            "control": {"request": {"method": "POST", "url": "https://x.test/api?ctrl=1"},
                        "expect": {"contains": "ok", "status": 200}},
        }
        out = _propose(ctx, {"title": "post", "endpoint": "https://x.test/api",
                             "cwe": ["CWE-79"], "witness": witness}, {},
                       RunGraph("t", asset="x.test"))
        self.assertTrue(out["ok"], out)

    def test_controle_compare_fora_do_escopo_e_recusado(self) -> None:
        from profanus.orchestrator import _propose
        ctx = Context(run_id="t", asset=Asset(kind="domain", value="x.test"),
                      workdir=self.tmp, limits=Limits())
        ctx.state["scope"] = {"host": "x.test", "methods": ["GET"], "exclusions": ["/admin"]}
        witness = {
            "request": {"method": "GET", "url": "https://x.test/ok"},
            "expect": {"contains": "ok", "status": 200},
            "control": {"request": {"method": "GET", "url": "https://x.test/ok?ctrl=1"},
                        "expect": {"contains": "ok", "status": 200},
                        "compare": {"request": {"method": "GET", "url": "https://x.test/admin"}}},
        }
        out = _propose(ctx, {"title": "controle compare", "endpoint": "https://x.test/ok",
                             "cwe": ["CWE-79"], "witness": witness}, {},
                       RunGraph("t", asset="x.test"))
        self.assertFalse(out["ok"])
        self.assertIn("compare", out["error"])

    def test_identidade_da_proposta_usa_so_campos_consumidos(self) -> None:
        from profanus.orchestrator import _action_identity
        base = {
            "title": "x", "endpoint": "https://x.test/a", "cwe": ["CWE-79"],
            "payload": "a=1", "severity": "high", "thought": "nota",
            "witness": {"request": {"method": "GET", "url": "https://x.test/a", "extra": 1},
                        "expect": {"contains": "ok"}, "samples": 1,
                        "control": {"request": {"method": "GET", "url": "https://x.test/b"},
                                    "expect": {"contains": "ok"}}},
        }
        outra = json.loads(json.dumps(base))
        outra["witness"]["request"]["extra"] = 2
        outra["witness"]["samples"] = 9
        self.assertEqual(_action_identity("propose", base), _action_identity("propose", outra))
        for campo, valor in (("payload", "a=2"), ("severity", "low"), ("thought", "outra")):
            mudou = json.loads(json.dumps(base))
            mudou[campo] = valor
            self.assertNotEqual(_action_identity("propose", base),
                                _action_identity("propose", mudou))

    def test_titulo_e_nota_sao_redigidos_na_evidencia_e_no_grafo(self) -> None:
        from profanus.orchestrator import _propose
        ctx = Context(run_id="t", asset=Asset(kind="domain", value="x.test"),
                      workdir=self.tmp, limits=Limits())
        witness = {
            "request": {"method": "GET", "url": "https://x.test/a"},
            "expect": {"contains": "ok", "status": 200},
            "control": {"request": {"method": "GET", "url": "https://x.test/b"},
                        "expect": {"contains": "ok", "status": 200}},
        }
        graph = RunGraph("t", asset="x.test")
        results: dict = {}
        out = _propose(ctx, {"title": "token=SEGREDO123", "thought": "senha=abc",
                             "endpoint": "https://x.test/a", "cwe": ["CWE-79"],
                             "witness": witness}, results, graph)
        self.assertTrue(out["ok"])
        with open(results["e3e"].candidates[0].evidence["path"], encoding="utf-8") as fh:
            text = fh.read()
        self.assertNotIn("SEGREDO123", text)
        self.assertNotIn("senha=abc", text)
        node = next(n for n in graph.to_dict()["nodes"] if n.get("kind") == "candidate")
        self.assertNotIn("SEGREDO123", node["title"])


if __name__ == "__main__":
    unittest.main()