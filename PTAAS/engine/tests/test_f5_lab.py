"""F5 ponta a ponta: o explorador propoe, o E4 decide. E a alucinacao cai.

O teste que importa e o segundo: um modelo que inventa uma prova NAO promove um achado.
E o que separa um agente de um gerador de relatorios.
"""
from __future__ import annotations

import json
import os
import re
import sys
import tempfile
import unittest
from unittest import mock

from profanus import gates, witness
from profanus.contract import Asset, Context, Limits, Observation, StageResult
from profanus.stages import e3e_agent, e4_confirm

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lab6 import Lab6  # noqa: E402

FORM = {"Content-Type": "application/x-www-form-urlencoded"}


def act(tool: str, args: dict | None = None) -> str:
    return json.dumps({"tool": tool, "args": args or {}})


def roteiro(base: str, charged: int = -50):
    """Um explorador de brinquedo: le a quota, paga com quantidade negativa, propoe.

    `charged` e o valor que ele DIZ ter visto — com -999, a proposta e uma alucinacao:
    o pedido reexecuta, mas nao contem esse valor.
    """
    st: dict = {}

    def fn(messages: list[dict]) -> str:
        joined = "\n".join(str(m.get("content") or "") for m in messages)
        tok = re.search(r'"token":"([0-9a-f]+)"', joined)
        if tok:
            st["tok"] = tok.group(1)
        if not st.get("tok"):
            return act("http", {"url": base + "/quote?item=curso"})
        if "charged" not in joined:
            return act("http", {"method": "POST", "url": base + "/pay",
                                "headers": FORM, "body": "token=%s&qty=-5" % st["tok"]})
        if st.get("proposed"):
            return act("done")
        st["proposed"] = True
        body = "token=%s&qty=-5" % st["tok"]
        near = "token=%s&qty=1" % st["tok"]
        return act("propose", {
            "title": "Quantidade negativa credita a conta (logica de pagamento)",
            "endpoint": base + "/pay",
            "cwe": ["CWE-1284", "CWE-840"],
            "severity": "high",
            "payload": body,
            "witness": {
                "request": {"method": "POST", "url": base + "/pay", "headers": FORM,
                            "body": body},
                "expect": {"contains": '"charged":%d' % charged, "status": 200},
                "control": {"request": {"method": "POST", "url": base + "/pay",
                                         "headers": FORM, "body": near},
                            "expect": {"contains": '"charged":%d' % charged, "status": 200}},
            }})

    return fn


def ctx_of(lab: Lab6, llm) -> Context:
    ctx = Context(run_id="f5", asset=Asset(kind="domain", value=lab.host), workdir=tempfile.mkdtemp(prefix="profanus-f5-"), limits=Limits(timeout=10, rps=50.0), remote="tisme", state={})
    ctx.state["http_full"] = witness.http_full
    ctx.state["probe"] = gates.http_probe(timeout=10)
    e1 = StageResult(stage="e1")
    for path, params in (("/quote", ["item"]), ("/pay", []), ("/balance", [])):
        url = lab.base + path
        e1.observations.append(Observation(stage="e1", tool="lab", target=url,
                                           kind="endpoint",
                                           data={"url": url, "params": params,
                                                 "status": 200, "source": "lab"}))
    ctx.state["e1"] = e1
    ctx.state["llm"] = llm
    return ctx


class F5Tests(unittest.TestCase):
    def setUp(self) -> None:
        # lab em 127.0.0.1: o netguard so o deixa passar com a escotilha
        patcher = mock.patch.dict(os.environ, {"PROFANUS_ALLOW_PRIVATE": "1"})
        patcher.start()
        self.addCleanup(patcher.stop)
        self.lab = Lab6()

    def tearDown(self) -> None:
        self.lab.close()

    def test_o_explorador_propoe_e_o_e4_prova(self) -> None:
        from profanus import agent
        ctx = ctx_of(self.lab, agent.CallableLLM(roteiro(self.lab.base)))
        e3e = e3e_agent.run(ctx)
        ctx.state["e3e"] = e3e
        self.assertEqual(len(e3e.candidates), 1, [c.title for c in e3e.candidates])
        self.assertEqual(e3e.candidates[0].stage, "e3e")
        self.assertLessEqual(e3e.candidates[0].severity, "high")
        ctx.state["e4"] = e4_confirm.run(ctx)
        findings = ctx.state["e5_findings"]
        self.assertEqual(len(findings), 1, [f.title for f in findings])
        self.assertTrue(findings[0].verdict.ok, findings[0].verdict.reason)
        self.assertIn("negativa", findings[0].title.lower())
        trace = json.load(open(ctx.state["e3e"].evidence[0]["path"], encoding="utf-8"))
        self.assertEqual(trace["proposals"], 1)
        self.assertIn("done", trace["stopped"])

    def test_a_alucinacao_e_derrubada_pelo_e4(self) -> None:
        from profanus import agent
        ctx = ctx_of(self.lab, agent.CallableLLM(roteiro(self.lab.base, charged=-999)))
        e3e = e3e_agent.run(ctx)
        ctx.state["e3e"] = e3e
        self.assertEqual(len(e3e.candidates), 1)      # o agente propoe...
        ctx.state["e4"] = e4_confirm.run(ctx)
        self.assertEqual(ctx.state["e5_findings"], [])   # ...e o E4 derruba
        logs = [c for c in json.load(open(ctx.state["e4"].evidence[0]["path"], encoding="utf-8"))["candidates"]]
        self.assertFalse(logs[0]["gate_log"]["witness"]["pass"])

    def test_sem_llm_a_etapa_diz_por_que_e_nao_inventa(self) -> None:
        ctx = ctx_of(self.lab, None)
        res = e3e_agent.run(ctx)
        self.assertEqual(res.candidates, [])
        rows = {r.cls: r for r in ctx.state["coverage_rows"]}
        self.assertIn("sem LLM configurado", rows["logic"].state())

    def test_o_orcamento_corta_e_o_run_continua(self) -> None:
        from profanus import agent
        ganancioso = agent.CallableLLM(
            lambda m: act("http", {"url": self.lab.base + "/quote?item=curso"}))
        ctx = ctx_of(self.lab, ganancioso)
        ctx.state["deadline"] = 0
        res = e3e_agent.run(ctx)
        self.assertEqual(res.candidates, [])
        trace = ctx.state["e3e_trace"]
        self.assertGreaterEqual(trace["steps_used"], 4)
        self.assertIn("orcamento", trace["stopped"])


if __name__ == "__main__":
    unittest.main()
