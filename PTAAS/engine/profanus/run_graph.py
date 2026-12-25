"""profanus/run_graph.py — o grafo de uma execução do orquestrador.

O run regista o que foi descoberto (nós), como se relaciona (arestas) e o que o
agente fez (ações). A saída tem de ser reproduzível: a mesma execução grava o
mesmo ficheiro, por isso nós e arestas saem sempre ordenados e as ações na
ordem em que foram executadas, sem repetições.

Formato devolvido por `to_dict()` (e gravado por `save()`):

    {
      "run_id": "...",
      "asset": "...",
      "nodes": [{"id": ..., "kind": ..., ...atributos}, ...],
      "edges": [{"src": ..., "rel": ..., "dst": ..., ...atributos}, ...],
      "actions": [{"id": ..., "tool": ..., "args": ..., "based_on": [...],
                   "status": ..., "result": ...}, ...],
    }

Os atributos do chamador ficam no próprio nó/aresta (`node["reason"]`, por
exemplo). Só as chaves reservadas (`id`/`kind` em nós, `src`/`rel`/`dst` em
arestas, e `attrs` em ambos) vão para um subobjeto `attrs`, para não apagarem a
identidade. Nós e arestas repetidos não duplicam; os atributos novos são
fundidos (o último valor vence). Ações são idempotentes por `action_id`: a
primeira gravação vence.
"""
from __future__ import annotations

import copy
import json
import os
from typing import Any

__all__ = ["RunGraph"]


def _chave(valor: Any) -> tuple[str, str]:
    """Ordenação estável para ids; no uso normal são strings."""
    return (type(valor).__name__, str(valor))


def _json(valor: Any, campo: str) -> Any:
    """Cópia destacada e garantidamente serializável em JSON."""
    try:
        return json.loads(json.dumps(valor, ensure_ascii=False, sort_keys=True))
    except (TypeError, ValueError) as exc:
        raise TypeError(f"{campo} tem de ser serializável em JSON: {exc}") from exc


def _ids(valores: Any) -> list[Any]:
    """Lista ordenada e sem duplicatas; uma string conta como um único id."""
    if valores is None:
        return []
    if isinstance(valores, (str, bytes)) or not hasattr(valores, "__iter__"):
        valores = [valores]
    return sorted(set(valores), key=_chave)


def _achatar(base: dict[str, Any], attrs: dict[str, Any],
             reservadas: frozenset[str]) -> dict[str, Any]:
    """Põe os atributos no próprio objeto, sem apagar as chaves de identidade.

    O consumidor lê `node["reason"]` e `edge["port"]` diretamente. Se um
    atributo colidir com uma chave reservada (ou se chamar `attrs`), fica no
    subobjeto `attrs`; os restantes continuam no nível de cima.
    """
    out = dict(base)
    colisoes: dict[str, Any] = {}
    for chave, valor in attrs.items():
        if chave in reservadas:
            colisoes[chave] = valor
        else:
            out[chave] = valor
    if colisoes:
        out["attrs"] = colisoes
    return out


def _no_saida(node: dict[str, Any]) -> dict[str, Any]:
    return _achatar({"id": node["id"], "kind": node["kind"]}, node["attrs"],
                    frozenset({"id", "kind", "attrs"}))


def _aresta_saida(edge: dict[str, Any]) -> dict[str, Any]:
    return _achatar({"src": edge["src"], "rel": edge["rel"], "dst": edge["dst"]},
                    edge["attrs"], frozenset({"src", "rel", "dst", "attrs"}))


class RunGraph:
    """Grafo dirigido de um run, com ações idempotentes e subgrafo limitado.

    A travessia de `subgraph` é bidirecional: partindo de uma semente entram
    tanto as arestas de saída como as de entrada, porque o contexto útil de um
    nó inclui também quem aponta para ele. O corte por `max_nodes` preserva as
    sementes e os nós mais próximos (ordem de BFS, desempate por id).
    """

    def __init__(self, run_id: Any, asset: Any = "") -> None:
        self.run_id = run_id
        self.asset = asset
        self._nodes: dict[Any, dict[str, Any]] = {}
        self._edges: dict[tuple[Any, Any, Any], dict[str, Any]] = {}
        self._actions: dict[Any, dict[str, Any]] = {}

    # -- escrita --------------------------------------------------------

    def add_node(self, node_id: Any, *args: Any, **attrs: Any) -> None:
        """Cria ou enriquece um nó sem o duplicar.

        O `kind` pode vir posicional (`add_node("n", "host")`) ou por keyword
        (`add_node("n", kind="host")`). Se vierem os dois, o posicional é o
        `kind` do nó e o keyword fica como atributo — assim `kind=` continua
        disponível para quem precisa de o guardar em `attrs`.
        """
        if len(args) > 1:
            raise TypeError("add_node aceita um único kind posicional")
        if args:
            kind = args[0]
        elif "kind" in attrs:
            kind = attrs.pop("kind")
        else:
            kind = ""
        self._upsert_node(node_id, kind, attrs)

    def _upsert_node(self, node_id: Any, kind: Any, attrs: dict[str, Any]) -> None:
        limpos = _json(attrs, "attrs")
        if not isinstance(limpos, dict):
            raise TypeError("attrs tem de ser um objeto")
        if node_id in self._nodes:
            self._nodes[node_id]["kind"] = kind
            self._nodes[node_id]["attrs"].update(limpos)
            return
        self._nodes[node_id] = {"id": node_id, "kind": kind, "attrs": limpos}

    def add_edge(self, *args: Any, **attrs: Any) -> None:
        """Cria ou enriquece uma aresta `(src, rel, dst)` sem a duplicar.

        Os três identificadores podem vir posicionais ou por keyword. Quando
        há três posicionais, `src=`, `rel=` e `dst=` passados por keyword são
        atributos da aresta, não a sua identidade.
        """
        if len(args) > 3:
            raise TypeError("add_edge aceita src, rel e dst")
        valores = list(args)
        for nome in ("src", "rel", "dst")[len(valores):]:
            if nome not in attrs:
                raise TypeError("add_edge precisa de src, rel e dst")
            valores.append(attrs.pop(nome))
        src, rel, dst = valores
        self._upsert_edge(src, rel, dst, attrs)

    def _upsert_edge(self, src: Any, rel: Any, dst: Any, attrs: dict[str, Any]) -> None:
        limpos = _json(attrs, "attrs")
        if not isinstance(limpos, dict):
            raise TypeError("attrs tem de ser um objeto")
        chave = (src, rel, dst)
        if chave in self._edges:
            self._edges[chave]["attrs"].update(limpos)
            return
        self._edges[chave] = {"src": src, "rel": rel, "dst": dst, "attrs": limpos}

    def record_action(
        self,
        action_id: Any,
        tool: Any,
        args: Any,
        based_on: Any = (),
        status: Any = "done",
        result: Any = None,
    ) -> None:
        """Regista uma ação; repetir o mesmo `action_id` não tem efeito.

        A primeira gravação vence para o mesmo id, mesmo que os argumentos ou o
        resultado seguintes sejam diferentes. `based_on` sai ordenado e sem
        duplicatas; uma string é tratada como um único id, não como caracteres.
        """
        if action_id in self._actions:
            return
        self._actions[action_id] = {
            "id": action_id,
            "tool": tool,
            "args": _json(args, "args"),
            "based_on": _ids(based_on),
            "status": status,
            "result": _json(result, "result"),
        }

    # -- leitura --------------------------------------------------------

    def has_action(self, action_id: Any) -> bool:
        return action_id in self._actions

    def actions(self) -> list[dict[str, Any]]:
        """Ações na ordem em que foram registadas, para a trilha ser auditável."""
        return [copy.deepcopy(a) for a in self._actions.values()]

    def _acoes_ordenadas(self) -> list[dict[str, Any]]:
        return [copy.deepcopy(self._actions[k]) for k in sorted(self._actions, key=_chave)]

    def to_dict(self) -> dict[str, Any]:
        """Fotografia JSON do grafo, com listas ordenadas e sem duplicatas."""
        nodes = [_no_saida(self._nodes[k]) for k in sorted(self._nodes, key=_chave)]
        edges = [_aresta_saida(self._edges[k])
                 for k in sorted(self._edges, key=lambda e: (
                     _chave(e[0]), _chave(e[1]), _chave(e[2])))]
        return {
            "run_id": self.run_id,
            "asset": self.asset,
            "nodes": nodes,
            "edges": edges,
            "actions": self._acoes_ordenadas(),
        }

    def subgraph(self, seed_ids: Any, depth: int = 1, max_nodes: int = 80) -> dict[str, Any]:
        """Subgrafo em volta de `seed_ids`, limitado e determinístico.

        Sementes que não existem no grafo são ignoradas. Arestas que apontam
        para fora do grafo também não criam nós. `truncated` só fica True quando
        `max_nodes` corta nós; limitar a profundidade não é truncamento.
        """
        limite = max(0, int(max_nodes))
        sementes = [s for s in _ids(seed_ids) if s in self._nodes]

        adj: dict[Any, set[Any]] = {}
        for src, _rel, dst in self._edges:
            if src in self._nodes and dst in self._nodes:
                adj.setdefault(src, set()).add(dst)
                adj.setdefault(dst, set()).add(src)

        ordem = list(sementes)
        visitados = set(sementes)
        fronteira = list(sementes)
        for _ in range(max(0, int(depth))):
            proxima: set[Any] = set()
            for nid in fronteira:
                for viz in adj.get(nid, ()):
                    if viz not in visitados:
                        proxima.add(viz)
            if not proxima:
                break
            novos = sorted(proxima, key=_chave)
            visitados.update(novos)
            ordem.extend(novos)
            fronteira = novos

        truncated = len(ordem) > limite
        escolhidos = ordem[:limite]
        mantidos = set(escolhidos)
        nodes = [_no_saida(self._nodes[nid]) for nid in sorted(mantidos, key=_chave)]
        edges = [
            _aresta_saida(self._edges[chave])
            for chave in sorted(self._edges, key=lambda e: (
                _chave(e[0]), _chave(e[1]), _chave(e[2])))
            if chave[0] in mantidos and chave[2] in mantidos
        ]
        return {
            "nodes": nodes,
            "edges": edges,
            "seeds": sementes,
            "truncated": truncated,
        }

    # -- persistência ---------------------------------------------------

    def save(self, path: Any) -> None:
        """Grava o grafo em JSON determinístico (chaves e listas ordenadas)."""
        destino = os.path.expanduser(os.fspath(path))
        pasta = os.path.dirname(os.path.abspath(destino))
        os.makedirs(pasta, exist_ok=True)
        texto = json.dumps(self.to_dict(), ensure_ascii=False, sort_keys=True, indent=2) + "\n"
        with open(destino, "w", encoding="utf-8", newline="\n") as fh:
            fh.write(texto)

    @classmethod
    def load(cls, path: Any) -> "RunGraph":
        """Lê um grafo gravado por `save()` e devolve uma instância nova.

        Aceita também o formato plano (`attrs` no próprio nó/aresta) e as
        chaves `s`/`t` das arestas da KB, para o mesmo ficheiro poder ser
        inspecionado ou migrado sem uma ferramenta à parte.
        """
        origem = os.path.expanduser(os.fspath(path))
        with open(origem, encoding="utf-8") as fh:
            data = json.load(fh)
        if not isinstance(data, dict):
            raise ValueError("run-graph.json tem de ser um objeto")
        graph = cls(data.get("run_id", ""), asset=data.get("asset", ""))

        nodes = data.get("nodes") or []
        if not isinstance(nodes, list):
            raise ValueError("nodes tem de ser uma lista")
        for row in nodes:
            if not isinstance(row, dict) or "id" not in row:
                continue
            attrs = {k: v for k, v in row.items() if k not in ("id", "kind", "attrs")}
            nested = row.get("attrs")
            if isinstance(nested, dict):
                attrs.update(nested)
            graph._upsert_node(row["id"], row.get("kind", ""), attrs)

        edges = data.get("edges") or []
        if not isinstance(edges, list):
            raise ValueError("edges tem de ser uma lista")
        for row in edges:
            if not isinstance(row, dict) or "rel" not in row:
                continue
            src = row.get("src", row.get("s"))
            dst = row.get("dst", row.get("t"))
            if src is None or dst is None:
                continue
            attrs = {k: v for k, v in row.items()
                         if k not in ("src", "dst", "s", "t", "rel", "attrs")}
            nested = row.get("attrs")
            if isinstance(nested, dict):
                attrs.update(nested)
            graph._upsert_edge(src, row["rel"], dst, attrs)

        actions = data.get("actions") or []
        if not isinstance(actions, list):
            raise ValueError("actions tem de ser uma lista")
        for row in actions:
            if not isinstance(row, dict):
                continue
            action_id = row.get("id", row.get("action_id"))
            if action_id is None:
                continue
            graph.record_action(
                action_id,
                row.get("tool", ""),
                row.get("args"),
                based_on=row.get("based_on") or (),
                status=row.get("status", "done"),
                result=row.get("result"),
            )
        return graph