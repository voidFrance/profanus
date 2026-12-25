"""Testes do grafo de execução: unicidade, ações idempotentes, subgrafo e persistência."""
from __future__ import annotations

import json
import os
import tempfile
import unittest

from profanus.run_graph import RunGraph


class RunGraphTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.mkdtemp(prefix="profanus-run-graph-")

    def test_nos_e_arestas_nao_duplicam(self) -> None:
        g = RunGraph("run-1", asset="exemplo.pt")
        g.add_node("b", "host", ip="10.0.0.2")
        g.add_node("a", "service", port=443)
        g.add_node("b", "host", ip="10.0.0.2")
        g.add_edge("a", "exposes", "b", port=443)
        g.add_edge("a", "exposes", "b", port=443)

        d = g.to_dict()
        self.assertEqual([n["id"] for n in d["nodes"]], ["a", "b"])
        self.assertEqual(len(d["edges"]), 1)
        self.assertEqual(d["nodes"][0]["kind"], "service")
        # atributos ficam no próprio nó/aresta, como o consumidor espera
        self.assertEqual(d["nodes"][1]["ip"], "10.0.0.2")
        self.assertEqual(d["edges"][0]["port"], 443)

    def test_atributo_kind_nao_substitui_o_kind_do_no(self) -> None:
        g = RunGraph("r")
        g.add_node("asset:exemplo.pt", "asset", kind="domain", value="exemplo.pt")
        node = g.to_dict()["nodes"][0]
        self.assertEqual(node["kind"], "asset")
        self.assertEqual(node["value"], "exemplo.pt")
        # a colisão com a chave reservada vai para attrs, sem apagar o kind do nó
        self.assertEqual(node["attrs"], {"kind": "domain"})

    def test_acao_idempotente_por_id(self) -> None:
        g = RunGraph("run-1")
        g.record_action("a1", "httpx", {"url": "https://x.test"},
                        based_on=("b", "a", "a"), status="done", result={"ok": True})
        g.record_action("a1", "httpx", {"url": "https://y.test"},
                        based_on=("c",), status="error", result={"ok": False})

        self.assertTrue(g.has_action("a1"))
        self.assertFalse(g.has_action("a2"))
        actions = g.actions()
        self.assertEqual(len(actions), 1)
        self.assertEqual(actions[0]["args"], {"url": "https://x.test"})
        self.assertEqual(actions[0]["based_on"], ["a", "b"])
        self.assertEqual(actions[0]["status"], "done")
        self.assertEqual(actions[0]["result"], {"ok": True})

    def test_persistencia_e_reload(self) -> None:
        g = RunGraph("run-42", asset="exemplo.pt")
        g.add_node("asset:exemplo.pt", "asset", kind="domain", value="exemplo.pt")
        g.add_node("stage:e0", "stage", stage="e0")
        g.add_edge("asset:exemplo.pt", "ran", "stage:e0")
        g.record_action("final:e4", "stage.run", {"stage": "e4"},
                        status="done", result={"ok": True})

        path = os.path.join(self.tmp, "sub", "run-graph.json")
        g.save(path)
        self.assertTrue(os.path.exists(path))

        g2 = RunGraph.load(path)
        self.assertIsInstance(g2, RunGraph)
        self.assertEqual(g2.to_dict(), g.to_dict())
        self.assertEqual(g2.actions(), g.actions())

    def test_subgrafo_por_profundidade(self) -> None:
        g = RunGraph("r")
        for nid in ("a", "b", "c", "d"):
            g.add_node(nid, "n")
        g.add_edge("a", "r", "b")
        g.add_edge("b", "r", "c")
        g.add_edge("c", "r", "d")

        um = g.subgraph(["a"], depth=1)
        self.assertEqual([n["id"] for n in um["nodes"]], ["a", "b"])
        self.assertEqual(
            [(e["src"], e["rel"], e["dst"]) for e in um["edges"]],
            [("a", "r", "b")],
        )
        self.assertEqual(um["seeds"], ["a"])
        self.assertFalse(um["truncated"])

        dois = g.subgraph(["a"], depth=2)
        self.assertEqual([n["id"] for n in dois["nodes"]], ["a", "b", "c"])

        # a travessia é bidirecional: a partir de c, b (entrada) e d (saída) entram
        vizinhos = g.subgraph(["c"], depth=1)
        self.assertEqual([n["id"] for n in vizinhos["nodes"]], ["b", "c", "d"])

    def test_subgrafo_limite_e_truncamento(self) -> None:
        g = RunGraph("r")
        for nid in ("a", "b", "c", "d", "e"):
            g.add_node(nid, "n")
        g.add_edge("a", "r", "b")
        g.add_edge("a", "r", "c")
        g.add_edge("b", "r", "d")
        g.add_edge("c", "r", "e")

        sub = g.subgraph(["a"], depth=2, max_nodes=3)
        self.assertEqual(len(sub["nodes"]), 3)
        self.assertTrue(sub["truncated"])
        ids = {n["id"] for n in sub["nodes"]}
        # sementes e vizinhos mais próximos vêm primeiro no corte
        self.assertIn("a", ids)
        self.assertTrue(all(e["src"] in ids and e["dst"] in ids for e in sub["edges"]))

        completo = g.subgraph(["a"], depth=2, max_nodes=80)
        self.assertFalse(completo["truncated"])
        self.assertEqual(len(completo["nodes"]), 5)

        vazio = g.subgraph(["a"], depth=2, max_nodes=0)
        self.assertEqual(vazio["nodes"], [])
        self.assertTrue(vazio["truncated"])

    def test_semente_desconhecida_e_ignorada(self) -> None:
        g = RunGraph("r")
        g.add_node("a", "n")
        g.add_edge("a", "r", "fantasma")

        sub = g.subgraph(["nao-existe"], depth=3)
        self.assertEqual(sub, {"nodes": [], "edges": [], "seeds": [], "truncated": False})

        misto = g.subgraph(["nao-existe", "a"], depth=2)
        self.assertEqual(misto["seeds"], ["a"])
        self.assertEqual([n["id"] for n in misto["nodes"]], ["a"])
        self.assertEqual(misto["edges"], [])

    def test_determinismo(self) -> None:
        g1 = RunGraph("r", asset="x")
        g1.add_node("b", "n", v=1)
        g1.add_node("a", "n", v=2)
        g1.add_edge("b", "r", "a")
        g1.add_edge("a", "r", "b")
        g1.record_action("a2", "t", {}, based_on=("b",))
        g1.record_action("a1", "t", {}, based_on=("a",))

        g2 = RunGraph("r", asset="x")
        g2.record_action("a1", "t", {}, based_on=("a",))
        g2.record_action("a2", "t", {}, based_on=("b",))
        g2.add_edge("a", "r", "b")
        g2.add_edge("b", "r", "a")
        g2.add_node("a", "n", v=2)
        g2.add_node("b", "n", v=1)

        self.assertEqual(g1.to_dict(), g2.to_dict())

        p1 = os.path.join(self.tmp, "g1.json")
        p2 = os.path.join(self.tmp, "g2.json")
        g1.save(p1)
        g2.save(p2)
        with open(p1, "rb") as fh1, open(p2, "rb") as fh2:
            self.assertEqual(fh1.read(), fh2.read())

        # o subgrafo também não depende da ordem de inserção
        g3 = RunGraph("r")
        g3.add_edge("a", "r", "b")
        g3.add_node("b", "n")
        g3.add_node("a", "n")
        g4 = RunGraph("r")
        g4.add_node("a", "n")
        g4.add_node("b", "n")
        g4.add_edge("a", "r", "b")
        self.assertEqual(g3.subgraph(["a"]), g4.subgraph(["a"]))

    def test_aresta_com_atributos_no_nivel_de_cima_e_preservada(self) -> None:
        g = RunGraph("r", asset="x")
        g.add_edge("a", "R", "b", port=443)
        p = os.path.join(self.tmp, "attrs.json")
        g.save(p)
        with open(p, encoding="utf-8") as fh:
            data = json.load(fh)
        data["edges"][0]["attrs"] = {"extra": True}
        with open(p, "w", encoding="utf-8") as fh:
            json.dump(data, fh)
        loaded = RunGraph.load(p)
        edge = loaded.to_dict()["edges"][0]
        self.assertEqual(edge["port"], 443)
        self.assertTrue(edge["extra"])


if __name__ == "__main__":
    unittest.main(verbosity=2)