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


# --- o adaptador real, com um `nodecode` falso: as frames e o 429 ---------------------
# O parser do `nodecode rpc` so tinha sido medido a mao, contra o organismo a serio. Um
# executavel falso poe o protocolo num teste sem rede: se a forma das frames mudar, o teste
# cai aqui e nao no meio de um pentest.

FAKE = '''#!/usr/bin/env python3
import json, os, sys
state = os.environ.get("FAKE_NC_STATE", "")
sys.stdin.readline()                      # a linha start_turn
fail = os.environ.get("FAKE_NC_FAIL", "")

def frame(kind, **kw):
    ev = {"type": kind}
    ev.update(kw)
    sys.stdout.write(json.dumps({"payload": {"frame": {"event": ev}}}) + chr(10))
    sys.stdout.flush()

if fail and not (state and os.path.exists(state)):
    if state:
        open(state, "w").write("1")
    frame("turn.failed", error="provider request failed [nodecode-free] with status %s" % fail)
    sys.exit(0)

frame("turn.assistant_message_completed", payload={"message": {"content": "ola do falso"}})
frame("turn.completed", **{"turn-number": 1})
'''


class NodecodeFrames(unittest.TestCase):
    def setUp(self) -> None:
        import os
        import tempfile
        self.dir = tempfile.mkdtemp(prefix="fakenc-")
        self.binary = os.path.join(self.dir, "nodecode")
        with open(self.binary, "w", encoding="utf-8") as f:
            f.write(FAKE)
        os.chmod(self.binary, 0o755)
        self.state = os.path.join(self.dir, "state")
        os.environ["FAKE_NC_STATE"] = self.state
        self._saved = {k: os.environ.get(k) for k in ("FAKE_NC_STATE", "FAKE_NC_FAIL")}

    def tearDown(self) -> None:
        import os
        for k, v in self._saved.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v

    def test_le_o_texto_da_frame_e_nao_da_conclusao(self) -> None:
        llm = agent.NodecodeRPC(binary=self.binary, timeout=10)
        self.assertEqual(llm.ask([{"role": "user", "content": "oi"}]), "ola do falso")

    def test_429_espera_e_tenta_uma_vez_mais(self) -> None:
        import os
        os.environ["FAKE_NC_FAIL"] = "429"
        llm = agent.NodecodeRPC(binary=self.binary, timeout=10, retry_wait=0.01)
        self.assertEqual(llm.ask([{"role": "user", "content": "oi"}]), "ola do falso")
        self.assertTrue(os.path.exists(self.state))       # houve mesmo um turno que falhou

    def test_429_sem_retries_e_erro_e_nao_silencio(self) -> None:
        import os
        os.environ["FAKE_NC_FAIL"] = "429"
        llm = agent.NodecodeRPC(binary=self.binary, timeout=10, retries=0)
        with self.assertRaises(RuntimeError) as e:
            llm.ask([{"role": "user", "content": "oi"}])
        self.assertIn("429", str(e.exception))

    def test_outra_falha_nao_espera(self) -> None:
        import os
        os.environ["FAKE_NC_FAIL"] = "500"
        llm = agent.NodecodeRPC(binary=self.binary, timeout=10, retry_wait=30.0)
        with self.assertRaises(RuntimeError) as e:
            llm.ask([{"role": "user", "content": "oi"}])
        self.assertIn("500", str(e.exception))


if __name__ == "__main__":
    unittest.main()
