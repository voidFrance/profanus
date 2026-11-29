"""F5 — o laco do agente, sem rede: o orcamento, a resposta invalida e a proposta."""
from __future__ import annotations

import json
import unittest

from profanus import agent


def act(tool: str, args: dict | None = None, thought: str = "") -> str:
    return json.dumps({"thought": thought, "tool": tool, "args": args or {}})


GOOD_WITNESS = {
    "request": {"method": "GET", "url": "http://x.test/a"},
    "expect": {"contains": "ok", "status": 200},
    "control": {"request": {"method": "GET", "url": "http://x.test/b"},
                "expect": {"contains": "ok", "status": 200}},
}


class ParseTests(unittest.TestCase):
    def test_o_objecto_vem_limpo_ou_entre_cercas(self) -> None:
        raw = json.dumps({"tool": "done", "args": {}})
        self.assertEqual(agent.parse_action(raw)[0]["tool"], "done")
        fenced = "```json\n" + raw + "\n```"
        self.assertEqual(agent.parse_action(fenced)[0]["tool"], "done")
        prose = "Vou ler a quota.\n" + raw + "\ne depois decido."
        self.assertEqual(agent.parse_action(prose)[0]["tool"], "done")

    def test_o_que_nao_e_accao_e_dito_por_nome(self) -> None:
        self.assertIsNone(agent.parse_action("nao sei")[0])
        self.assertIn("ferramenta desconhecida", agent.parse_action(act("curl"))[1])
        self.assertIn("nao ha um objecto JSON", agent.parse_action('{"tool": "done",')[1])
        self.assertIn("JSON invalido", agent.parse_action('{"tool": "done" "args": {}}')[1])
        self.assertIn("args", agent.parse_action('{"tool": "done", "args": 3}')[1])


class ProposalTests(unittest.TestCase):
    def test_sem_controlo_nao_e_proposta(self) -> None:
        w = dict(GOOD_WITNESS, control=None)
        p = agent.Proposal(title="t", endpoint="http://x.test/a", witness=w)
        ok, why = p.valid()
        self.assertFalse(ok)
        self.assertIn("controlo", why)

    def test_sem_expect_nao_e_proposta(self) -> None:
        w = dict(GOOD_WITNESS, expect={})
        ok, why = agent.Proposal(title="t", endpoint="http://x.test/a", witness=w).valid()
        self.assertFalse(ok)
        self.assertIn("expect", why)

    def test_a_completa_passa(self) -> None:
        self.assertTrue(agent.Proposal(title="t", endpoint="http://x.test/a",
                                       witness=GOOD_WITNESS).valid()[0])


class LoopTests(unittest.TestCase):
    def test_done_para_o_laco(self) -> None:
        props, tr = agent.explore(agent.ScriptedLLM([act("done")]), {}, "contexto")
        self.assertEqual(props, [])
        self.assertIn("done", tr["stopped"])
        self.assertEqual(tr["steps_used"], 1)

    def test_o_orcamento_de_passos_corta(self) -> None:
        calls = {"http": lambda args: "ok"}
        llm = agent.ScriptedLLM([act("http", {"url": "http://x.test/a"})] * 6)
        props, tr = agent.explore(llm, calls, "c", agent.Budget(steps=3, tool_calls=10, seconds=30))
        self.assertEqual(tr["steps_used"], 3)
        self.assertEqual(tr["calls_used"], 3)
        self.assertIn("passos esgotado", tr["stopped"])

    def test_o_orcamento_de_chamadas_corta(self) -> None:
        calls = {"http": lambda args: "ok"}
        llm = agent.ScriptedLLM([act("http", {"url": "http://x.test/a"})] * 6)
        _, tr = agent.explore(llm, calls, "c", agent.Budget(steps=9, tool_calls=2, seconds=30))
        self.assertEqual(tr["calls_used"], 2)
        self.assertIn("chamadas esgotado", tr["stopped"])

    def test_duas_respostas_invalidas_param(self) -> None:
        llm = agent.ScriptedLLM(["nao sei", "continua a nao saber"])
        _, tr = agent.explore(llm, {}, "c")
        self.assertIn("invalida duas vezes", tr["stopped"])
        self.assertEqual(llm.calls, 2)

    def test_uma_resposta_invalida_ainda_tem_segunda_chance(self) -> None:
        llm = agent.ScriptedLLM(["lixo", act("done")])
        _, tr = agent.explore(llm, {}, "c")
        self.assertIn("done", tr["stopped"])

    def test_a_proposta_incompleta_volta_com_a_razao(self) -> None:
        bad = act("propose", {"title": "x", "endpoint": "http://x.test/a",
                               "witness": {"request": {"url": "http://x.test/a"}, "expect": {"contains": "x"}}})
        good = act("propose", {"title": "leitura cruzada", "endpoint": "http://x.test/a",
                                "cwe": ["CWE-639"], "witness": GOOD_WITNESS})
        llm = agent.ScriptedLLM([bad, good, act("done")])
        props, tr = agent.explore(llm, {}, "c")
        self.assertEqual([p.title for p in props], ["leitura cruzada"])
        self.assertIn("controlo", str(tr["steps"][0].get("error")))

    def test_a_ferramenta_que_rebenta_nao_mata_o_laco(self) -> None:
        def boom(args):
            raise RuntimeError("sem rede")
        llm = agent.ScriptedLLM([act("http", {"url": "http://x.test/a"}), act("done")])
        _, tr = agent.explore(llm, {"http": boom}, "c")
        self.assertIn("erro", str(tr["steps"][0]["result"]))
        self.assertIn("done", tr["stopped"])


if __name__ == "__main__":
    unittest.main()
