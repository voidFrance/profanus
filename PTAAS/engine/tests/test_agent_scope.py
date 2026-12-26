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
        forbidden = [u for u in calls if any(x in u for x in ("evil.test", "127.0.0.1", "169.254.169.254")) or u.endswith("/a")]
        self.assertEqual(forbidden, [])
        self.assertEqual(res.candidates, [])

    def test_host_do_ativo_chama_o_transporte_e_o_trace_nao_guarda_corpo(self) -> None:
        calls: list[str] = []

        def http(url, timeout=20, **_kw):
            calls.append(url)
            if url.endswith("/a"):
                return 200, {"set-cookie": "sid=secret; HttpOnly; Secure", "x-frame-options": "DENY"}, b"Bearer abcdefghij"
            return 404, {}, b""

        ctx = _ctx()
        ctx.state["http_full"] = http
        ctx.state["llm"] = agent.ScriptedLLM([
            act("http", {"url": "https://alvo.test/a", "headers": {"Authorization": "Bearer nope", "Accept": "text/plain"}}),
            act("done"),
        ])
        e3e_agent.run(ctx)
        self.assertIn("https://alvo.test/a", calls)
        trace = ctx.state["e3e_trace"]
        dumped = json.dumps(trace)
        self.assertNotIn("abcdefghij", dumped)
        self.assertNotIn("secret", dumped)
        all_steps = [s for sub in trace.get("subagents", []) for s in sub.get("steps", [])]
        self.assertTrue(all_steps)
        self.assertTrue(all("result" not in step for step in all_steps))

    def test_seed_segue_redirect_para_www_e_expoe_headers(self) -> None:
        def http(url, timeout=20, **_kw):
            if url == "https://alvo.test/":
                return 308, {"Location": "https://www.alvo.test/"}, b""
            if url == "https://www.alvo.test/":
                return 200, {
                    "X-Frame-Options": "DENY",
                    "Set-Cookie": "sid=supersecret; HttpOnly; Secure; SameSite=Lax",
                }, b'<a href="/login">Login</a><script src="/_next/static/app.js"></script>'
            if url == "https://www.alvo.test/_next/static/app.js":
                return 200, {}, b'fetch("/api/health"); fetch("/api/users");'
            return 404, {}, b""

        ctx = _ctx()
        ctx.state["http_full"] = http
        self.assertIn("www.alvo.test", agent_scope.hosts_of(ctx))
        from profanus.ratelimit import TokenBucket
        seed = e3e_agent._fast_seed_surface(ctx, http, 5, TokenBucket(100))
        self.assertEqual(seed["live_base"], "https://www.alvo.test")
        self.assertEqual(seed["home_status"], 200)
        self.assertEqual(seed["home_headers"].get("x-frame-options"), "DENY")
        self.assertIn("sid=[redacted]; HttpOnly; Secure; SameSite=Lax", seed["home_cookies"])
        self.assertNotIn("supersecret", seed["home_cookies"])
        self.assertIn("/api/health", seed["api_routes"])
        self.assertIn("/login", seed["page_routes"])

        tools = e3e_agent._tools(ctx, http, 5, TokenBucket(100))
        self.assertNotIn("browser", tools)
        out = tools["http"]({"url": "https://alvo.test/"})
        self.assertIn("location: https://www.alvo.test/", out)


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
        self.assertEqual(llm.reasoning, "low")
        self.assertNotIn("kimi", llm.model)

    def test_orquestrador_usa_glm_flash_abliterated_no_effort_max(self) -> None:
        env = {
            "PROFANUS_LLM_KEY": "abl_test",
            "PROFANUS_LLM_MODEL": "deepseek-v4.1-flash-abliterated-fast",
            "PROFANUS_LLM_REASONING": "low",
            "PROFANUS_ORCHESTRATOR_REASONING": "",
            "REFUSELESS_API_KEY": "",
        }
        with mock.patch.dict(os.environ, env, clear=False):
            llm = agent.llm_for_orchestrator()
        self.assertIsNotNone(llm)
        assert llm is not None
        self.assertEqual(llm.model, "glm-5.3-flash-abliterated")
        self.assertEqual(llm.reasoning, "max")
        body = llm.request_body([{"role": "user", "content": "oi"}])
        self.assertEqual(body["model"], "glm-5.3-flash-abliterated")
        self.assertEqual(body["reasoning_effort"], "max")
        self.assertEqual(body["max_tokens"], 4096)

    def test_subagente_respeita_profanus_subagent_reasoning(self) -> None:
        env = {
            "PROFANUS_LLM_KEY": "abl_test",
            "PROFANUS_LLM_REASONING": "low",
            "PROFANUS_SUBAGENT_REASONING": "high",
            "REFUSELESS_API_KEY": "",
        }
        with mock.patch.dict(os.environ, env, clear=False):
            llm = agent.llm_for_e3e("quick")
        self.assertIsNotNone(llm)
        assert llm is not None
        self.assertEqual(llm.model, "deepseek-v4.1-flash-abliterated-fast")
        self.assertEqual(llm.reasoning, "high")
        self.assertEqual(llm.max_tokens, 2048)
        self.assertEqual(llm.timeout, 35)

    def test_contexto_dos_subagentes_inclui_escopo_e2_e_prioriza_api(self) -> None:
        from profanus.contract import Candidate, CoverageRow, Observation, StageResult
        ctx = _ctx()
        ctx.state["scope"] = {"host": "x.test", "methods": ["GET", "POST"], "exclusions": ["/logout"], "max_rps": 3}
        ctx.state["e0"] = StageResult(stage="e0", observations=[
            Observation(stage="e0", tool="httpx", target="x.test", kind="component", data={"name": "next", "version": "15.1"}),
        ])
        ctx.state["e1"] = StageResult(stage="e1", observations=[
            Observation(stage="e1", tool="katana", target="http://x.test/sobre", kind="endpoint",
                        data={"url": "http://x.test/sobre", "status": 200}),
            Observation(stage="e1", tool="katana", target="http://x.test/api/search", kind="endpoint",
                        data={"url": "http://x.test/api/search", "params": ["q"], "status": 200}),
            Observation(stage="e1", tool="katana", target="http://x.test/logo.png", kind="endpoint",
                        data={"url": "http://x.test/logo.png", "status": 200}),
        ])
        ctx.state["e2"] = StageResult(stage="e2", candidates=[
            Candidate(stage="e2", title="Next CVE", cve=["CVE-2025-29927"], endpoint="http://x.test"),
        ])
        ctx.state["e3"] = StageResult(stage="e3", candidates=[
            Candidate(stage="e3", title="HSTS ausente", endpoint="http://x.test"),
        ])
        ctx.state["coverage_rows"] = [CoverageRow(cls="idor", applicable=1, tested=0, failed=0, na="sem contas")]
        text = e3e_agent.context_of(ctx, include_target=False)
        self.assertNotIn("alvo:", text)
        self.assertIn("escopo_autorizado: methods=GET,POST; exclusions=/logout; max_rps=3", text)
        self.assertIn("componentes_e_tecnologias: next 15.1", text)
        self.assertIn("CVE-2025-29927", text)
        self.assertIn("ja_achado (1, nao repetir): HSTS ausente", text)
        self.assertIn("nao_testado: idor (sem contas)", text)
        self.assertNotIn("logo.png", text)
        self.assertLess(text.index("/api/search"), text.index("/sobre"))

    def test_proposal_from_normaliza_cwe_e_preserva_remediation(self) -> None:
        args = {
            "title": "IDOR no pedido",
            "endpoint": "http://x.test/api/orders/2",
            "cwe": ["639", "cwe-284"],
            "severity": "high",
            "remediation": "Validar ownership no servidor antes de retornar o pedido.",
            "witness": {
                "request": {"method": "GET", "url": "http://x.test/api/orders/2"},
                "expect": {"contains": "alice", "status": 200},
                "control": {"request": {"method": "GET", "url": "http://x.test/api/orders/999"},
                            "expect": {"contains": "alice", "status": 200}},
            },
        }
        p, why = agent._proposal_from(args)
        self.assertIsNotNone(p, why)
        assert p is not None
        self.assertEqual(p.cwe, ["CWE-639", "CWE-284"])
        self.assertEqual(p.remediation, "Validar ownership no servidor antes de retornar o pedido.")
