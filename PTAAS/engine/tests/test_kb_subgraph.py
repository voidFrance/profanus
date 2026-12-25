from __future__ import annotations

import json
import os
import tempfile
import unittest

from profanus.kb import KB


def _node(nid: str, typ: str, label: str, **extra) -> dict:
    return {"id": nid, "type": typ, "label": label, **extra}


def _edge(s: str, rel: str, t: str) -> dict:
    return {"s": s, "rel": rel, "t": t}


class SubgraphTests(unittest.TestCase):
    """Subgrafo sobre um graph.json sintético: não depende do grafo real da KB."""

    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.nodes = [
            _node("a", "cwe", "Alpha", desc="propriedade grande " * 500),
            _node("b", "capec", "Beta"),
            _node("c", "attack-tecnica", "Gamma"),
            _node("d", "sigma", "Delta"),
            _node("e", "cve", "Epsilon"),
            _node("f", "cve", "Zeta"),
        ]
        self.edges = [
            _edge("a", "AttackedBy", "b"),
            _edge("b", "MapsTo", "c"),
            _edge("d", "Detects", "c"),
            _edge("e", "HasWeakness", "a"),
            _edge("e", "ExploitedAs", "c"),
            _edge("f", "HasWeakness", "a"),
            _edge("e", "HasWeakness", "a"),  # duplicata de propósito
        ]
        self.kb = self._kb("graph.json", self.nodes, self.edges)

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def _kb(self, nome: str, nodes: list[dict], edges: list[dict]) -> KB:
        path = os.path.join(self.tmp.name, nome)
        with open(path, "w", encoding="utf-8") as fh:
            json.dump({"meta": {}, "nodes": nodes, "edges": edges}, fh)
        return KB(path)

    def test_profundidade_zero_um_e_dois(self) -> None:
        r0 = self.kb.subgraph(["a"], depth=0)
        self.assertEqual([n["id"] for n in r0["nodes"]], ["a"])
        self.assertEqual(r0["edges"], [])
        self.assertFalse(r0["truncated"])

        r1 = self.kb.subgraph(["a"], depth=1)
        self.assertEqual([n["id"] for n in r1["nodes"]], ["a", "b", "e", "f"])
        self.assertEqual(r1["edges"], [
            {"s": "a", "rel": "AttackedBy", "t": "b"},
            {"s": "e", "rel": "HasWeakness", "t": "a"},
            {"s": "f", "rel": "HasWeakness", "t": "a"},
        ])

        r2 = self.kb.subgraph(["a"], depth=2)
        self.assertEqual([n["id"] for n in r2["nodes"]], ["a", "b", "c", "e", "f"])
        self.assertEqual(r2["edges"], [
            {"s": "a", "rel": "AttackedBy", "t": "b"},
            {"s": "b", "rel": "MapsTo", "t": "c"},
            {"s": "e", "rel": "ExploitedAs", "t": "c"},
            {"s": "e", "rel": "HasWeakness", "t": "a"},
            {"s": "f", "rel": "HasWeakness", "t": "a"},
        ])

        # `d` só entra no terceiro salto: a -> b -> c <- d.
        r3 = self.kb.subgraph(["a"], depth=3)
        self.assertEqual([n["id"] for n in r3["nodes"]], ["a", "b", "c", "d", "e", "f"])
        self.assertEqual(r3["edges"], [
            {"s": "a", "rel": "AttackedBy", "t": "b"},
            {"s": "b", "rel": "MapsTo", "t": "c"},
            {"s": "d", "rel": "Detects", "t": "c"},
            {"s": "e", "rel": "ExploitedAs", "t": "c"},
            {"s": "e", "rel": "HasWeakness", "t": "a"},
            {"s": "f", "rel": "HasWeakness", "t": "a"},
        ])

    def test_filtro_de_relacao(self) -> None:
        r = self.kb.subgraph(["a"], depth=2, relations=["HasWeakness"])
        self.assertEqual([n["id"] for n in r["nodes"]], ["a", "e", "f"])
        self.assertEqual(r["edges"], [
            {"s": "e", "rel": "HasWeakness", "t": "a"},
            {"s": "f", "rel": "HasWeakness", "t": "a"},
        ])
        # String solta também é aceita, sem virar um conjunto de letras.
        self.assertEqual(self.kb.subgraph(["a"], depth=2, relations="HasWeakness"), r)

    def test_semente_desconhecida_e_ignorada(self) -> None:
        vazio = {"seeds": [], "nodes": [], "edges": [], "truncated": False}
        self.assertEqual(self.kb.subgraph(["nao-existe"], depth=3), vazio)
        misto = self.kb.subgraph(["nao-existe", "a"], depth=0)
        self.assertEqual(misto["seeds"], ["a"])
        self.assertEqual([n["id"] for n in misto["nodes"]], ["a"])

    def test_limite_de_nos_e_arestas(self) -> None:
        kb = self._kb(
            "limites.json",
            [_node(x, "t", x.upper()) for x in "abcde"],
            [
                _edge("a", "R", "b"),
                _edge("a", "R", "c"),
                _edge("a", "R", "d"),
                _edge("a", "R", "e"),
                _edge("b", "S", "c"),
            ],
        )
        completo = kb.subgraph(["a"], depth=1)
        self.assertFalse(completo["truncated"])
        self.assertEqual(len(completo["nodes"]), 5)
        self.assertEqual(len(completo["edges"]), 5)

        so_nos = kb.subgraph(["a"], depth=1, max_nodes=3)
        self.assertTrue(so_nos["truncated"])
        self.assertEqual([n["id"] for n in so_nos["nodes"]], ["a", "b", "c"])
        # A aresta b-S->c só existe com as duas pontas dentro do corte.
        self.assertEqual(so_nos["edges"], [
            {"s": "a", "rel": "R", "t": "b"},
            {"s": "a", "rel": "R", "t": "c"},
            {"s": "b", "rel": "S", "t": "c"},
        ])

        so_arestas = kb.subgraph(["a"], depth=1, max_edges=2)
        self.assertTrue(so_arestas["truncated"])
        self.assertEqual(len(so_arestas["nodes"]), 5)
        self.assertEqual(so_arestas["edges"], [
            {"s": "a", "rel": "R", "t": "b"},
            {"s": "a", "rel": "R", "t": "c"},
        ])

        # A semente sobrevive ao corte mesmo quando o id dela perderia para os vizinhos.
        kb_z = self._kb(
            "semente.json",
            [_node(x, "t", x.upper()) for x in ("z", "a", "b")],
            [_edge("z", "R", "a"), _edge("z", "R", "b")],
        )
        com_semente = kb_z.subgraph(["z"], depth=1, max_nodes=2)
        self.assertTrue(com_semente["truncated"])
        self.assertEqual([n["id"] for n in com_semente["nodes"]], ["a", "z"])
        self.assertEqual(com_semente["edges"], [{"s": "z", "rel": "R", "t": "a"}])

    def test_determinismo_e_sem_duplicatas(self) -> None:
        a = self.kb.subgraph(["a", "f"], depth=3)
        b = self.kb.subgraph(["f", "a"], depth=3)
        self.assertEqual(a, b)
        self.assertEqual(a, self.kb.subgraph(["a", "f"], depth=3))

        ids = [n["id"] for n in a["nodes"]]
        pares = [(e["s"], e["rel"], e["t"]) for e in a["edges"]]
        self.assertEqual(ids, sorted(set(ids)))
        self.assertEqual(pares, sorted(set(pares)))
        self.assertIn({"s": "e", "rel": "HasWeakness", "t": "a"}, a["edges"])
        self.assertEqual(len([e for e in a["edges"] if e["s"] == "e" and e["rel"] == "HasWeakness"]), 1)

        # Mesma entrada com as arestas noutra ordem no ficheiro: mesma saída.
        invertido = self._kb("invertido.json", self.nodes, list(reversed(self.edges)))
        self.assertEqual(invertido.subgraph(["a", "f"], depth=3), a)

    def test_nos_sem_propriedades_grandes(self) -> None:
        r = self.kb.subgraph(["a"], depth=0)
        self.assertEqual(set(r), {"seeds", "nodes", "edges", "truncated"})
        for node in r["nodes"]:
            self.assertEqual(set(node), {"id", "type", "label"})
        self.assertEqual(r["nodes"][0], {"id": "a", "type": "cwe", "label": "Alpha"})


if __name__ == "__main__":
    unittest.main()