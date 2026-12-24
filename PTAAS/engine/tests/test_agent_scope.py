"""Jail do explorador e o corpo do pedido ao modelo fast. Sem rede."""
from __future__ import annotations

import json
import os
import unittest
from unittest import mock

from profanus import agent, agent_scope
from profanus.contract import Asset, Context, Limits
from profanus.stages import e3e_agent


def act(tool: str, args: dict | None = None) -> str:
    return json.dumps({"tool": tool, "args": args or {}})


def _ctx(host: str = "alvo.test") -> Context:
    ctx = Context(run_id="scope", asset=Asset(kind="domain", value=host),
                  workdir="/tmp", limits=Limits(timeout=5, rps=50), remote="offline", state={})
    return ctx


class UrlTests(unittest.TestCase):
    def test_host_do_ativo_passa_e_o_resto_nao(self) -> None:
        allowed = {"alvo.test"}
        self.assertTrue(agent_scope.url_allowed("https://alvo.test/a", allowed)[0])
        self.assertFalse(agent_scope.url_allowed("https://evil.test/", allowed)[0])
        self.assertFalse(agent_scope.url_allowed("http://127.0.0.1/", allowed)[0])
        self.assertFalse(agent_scope.url_allowed("http://169.254.169.254/latest", allowed)[0])
        self.assertIn("userinfo", agent_scope.url_allowed("http://a@alvo.test/", allowed)[1])

    def test_loopback_so_quando_e_o_ativo(self) -> None:
        ok, _ = agent_scope.url_allowed("http://127.0.0.1:9/a", {"127.0.0.1:9"})
        self.assertTrue(ok)
        bad, why = agent_scope.url_allowed("http://127.0.0.1:10/a", {"127.0.0.1:9"})
        self.assertFalse(bad)
        self.assertTrue(why)

    def test_metadata_nunca_passa_mesmo_listado(self) -> None:
        ok, why = agent_scope.url_allowed("http://169.254.169.254/", {"169.254.169.254"})
        self.assertFalse(ok)
        self.assertIn("metadata", why)


class ToolTests(unittest.TestCase):
    def test_http_para_fora_nao_chama_o_transporte(self) -> None:
        calls: list[str] = []

        def http(url, timeout=20, **_kw):
            calls.append(url)
            return 200, {}, b"ok"

        ctx = _ctx()
        ctx.state["http_full"] = http
        ctx.state["llm"] = agent.ScriptedLLM([
            act("http", {"url": "http://evil.test/"}),
            act("http", {"url": "http://127.0.0.1/"}),
            act("http", {"url": "http://169.254.169.254/"}),
            act("http", {"method": "DELETE", "url": "https://alvo.test/a"}),
            act("done"),
        ])
        res = e3e_agent.run(ctx)
        self.assertEqual(calls, [])
        self.assertEqual(res.candidates, [])

    def test_host_do_ativo_chama_o_transporte_e_o_trace_nao_guarda_corpo(self) -> None:
        calls: list[str] = []

        def http(url, timeout=20, **_kw):
            calls.append(url)
            return 200, {"set-cookie": "sid=secret"}, b"Bearer abcdefghij"

        ctx = _ctx()
        ctx.state["http_full"] = http
        ctx.state["llm"] = agent.ScriptedLLM([
            act("http", {"url": "https://alvo.test/a", "headers": {"Authorization": "Bearer nope", "Accept": "text/plain"}}),
            act("done"),
        ])
        e3e_agent.run(ctx)
        self.assertEqual(calls, ["https://alvo.test/a"])
        trace = ctx.state["e3e_trace"]
        dumped = json.dumps(trace)
        self.assertNotIn("abcdefghij", dumped)
        self.assertNotIn("resultado", json.dumps(trace.get("steps")))
        self.assertTrue(all("result" not in step for step in trace["steps"]))


class ProposalScopeTests(unittest.TestCase):
    def test_expect_diferente_nao_e_proposta(self) -> None:
        w = {
            "request": {"method": "GET", "url": "http://alvo.test/a"},
            "expect": {"status": 200},
            "control": {"request": {"method": "GET", "url": "http://alvo.test/b"},
                        "expect": {"status": 999}},
        }
        ok, why = agent.Proposal(title="t", endpoint="http://alvo.test/a", witness=w).valid()
        self.assertFalse(ok)
        self.assertIn("expect", why)

    def test_pedido_igual_ao_controlo_nao_e_proposta(self) -> None:
        req = {"method": "GET", "url": "http://alvo.test/a"}
        w = {"request": req, "expect": {"contains": "x"},
             "control": {"request": dict(req), "expect": {"contains": "x"}}}
        ok, why = agent.Proposal(title="t", endpoint=req["url"], witness=w).valid()
        self.assertFalse(ok)
        self.assertIn("diferente", why)

    def test_proposta_fora_do_ativo_nao_vira_candidato(self) -> None:
        witness = {
            "request": {"method": "GET", "url": "http://evil.test/a"},
            "expect": {"contains": "x"},
            "control": {"request": {"method": "GET", "url": "http://evil.test/b"},
                        "expect": {"contains": "x"}},
        }
        ctx = _ctx()
        ctx.state["http_full"] = lambda *a, **k: (200, {}, b"x")
        ctx.state["llm"] = agent.ScriptedLLM([
            act("propose", {"title": "fora", "endpoint": "http://evil.test/a", "witness": witness}),
            act("done"),
        ])
        res = e3e_agent.run(ctx)
        self.assertEqual(res.candidates, [])


class FastModelTests(unittest.TestCase):
    def test_o_pedido_leva_o_fast_e_reasoning_off(self) -> None:
        llm = agent.OpenAIChat(url="https://api.refuseless.com/v1/chat/completions",
                                key="k", model=agent.FAST_MODEL, reasoning="off")
        body = llm.request_body([{"role": "user", "content": "oi"}])
        self.assertEqual(body["model"], "deepseek-v4.1-flash-abliterated-fast")
        self.assertEqual(body["reasoning_effort"], "off")

    def test_o_e3e_ignora_outro_modelo_no_env(self) -> None:
        env = {
            "PROFANUS_LLM_KEY": "abl_test",
            "PROFANUS_LLM_MODEL": "kimi-k3.1-pro-abliterated",
            "REFUSELESS_API_KEY": "",
        }
        with mock.patch.dict(os.environ, env, clear=False):
            llm = agent.llm_for_e3e()
        self.assertIsNotNone(llm)
        assert llm is not None
        self.assertEqual(llm.model, agent.FAST_MODEL)
        self.assertEqual(llm.reasoning, "off")
        self.assertNotIn("kimi", llm.model)
