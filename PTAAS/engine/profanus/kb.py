"""profanus/kb.py — o grafo profanus-kb como base de conhecimento do motor.

Um ficheiro (`graph.json`, ~13 mil nós e ~52 mil arestas) responde ao que o relatório precisa
além da prova: o que corrigir (mitigação do CWE), que controlo falhou (NIST 800-53), como o
cliente teria detectado (Sigma, CAR, estratégia de detecção do ATT&CK e o canal de log), que
contramedida aplicar (D3FEND) e o que se sabe da exploração do CVE (KEV, EPSS, maturidade,
ferramentas que o atacam).

A KB é **opcional**: sem `graph.json` no disco o motor segue exatamente como antes e `KB.get()`
devolve `None`. O caminho vem de `PROFANUS_KB` (o próprio graph.json ou a pasta do repo); sem
a variável procuramos `~/Projects/profanus-kb/graph.json` e a pasta irmã do motor.

Toda resposta é ordenada e pura: o relatório tem de sair byte a byte igual para a mesma entrada.
"""
from __future__ import annotations

import importlib.util
import json
import os
import re
from collections import defaultdict
from typing import Any

DEFAULT_PATHS = (
    "~/Projects/profanus-kb/graph.json",
    os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "..", "profanus-kb", "graph.json"),
)

_STOP = frozenset("the of and for with from into via during using used use to in on by a an as at is are be not no all any its their this that which when".split())
_WORD = re.compile(r"[a-z0-9]{3,}")


def _tokens(*names: str) -> set[str]:
    """Palavras significativas de um nome, para casar a regra Sigma com a fraqueza ("Cross Site
    Scripting Strings" com "Cross-Site Scripting (XSS)"). Sem isto a regra mostrada é a mais
    severa, não a mais próxima."""
    out: set[str] = set()
    for name in names:
        out.update(w for w in _WORD.findall(name.lower()) if w not in _STOP)
    return out


def _sentence(text: str, limit: int) -> str:
    """Uma frase de correção, sem citações [REF-n] nem reticências do XML."""
    t = re.sub(r"\[[^\]]*\]", "", str(text)).strip()
    t = re.split(r"\.\s|…", t)[0].strip(" .;,")
    return t if len(t) <= limit else t[: limit - 1].rsplit(" ", 1)[0] + "…"


def _canon_componente(valor: Any) -> str:
    """Nome de produto comparável: minúsculas, só letras/dígitos.

    `HTTP Server`, `http_server` e `http-server` viram `httpserver`. A comparação
    é exata; não se usa substring para não casar `nginx` com todo pacote que
    contém "nginx" no nome.
    """
    return re.sub(r"[^a-z0-9]+", "", str(valor or "").lower())


def _variantes_nome(*nomes: Any) -> set[str]:
    out: set[str] = set()
    for nome in nomes:
        texto = str(nome or "").replace("\\_", " ").strip()
        if not texto:
            continue
        cheio = _canon_componente(texto)
        if cheio:
            out.add(cheio)
        # Pacotes Maven/npm/Go: o nome útil costuma ser o último segmento.
        base = re.split(r"[:/]", texto)[-1]
        curto = _canon_componente(base)
        if curto:
            out.add(curto)
    return out


def _partes_cpe(criteria: Any) -> list[str]:
    return re.split(r"(?<!\\):", str(criteria or ""))


def _variantes_cpe(criteria: Any) -> set[str]:
    p = _partes_cpe(criteria)
    if len(p) < 5 or p[0] != "cpe" or p[1] != "2.3":
        return set()
    vendor, produto = p[3].replace("\\_", " "), p[4].replace("\\_", " ")
    out = _variantes_nome(produto)
    if vendor and produto:
        out |= _variantes_nome(vendor + " " + produto)
    return out


def _aliases_cve(node: dict) -> set[str]:
    """Nomes pelos quais um componente detectado pode se referir a este CVE."""
    vendor, produto = node.get("vendor"), node.get("product")
    out = _variantes_nome(produto)
    if vendor and produto:
        out |= _variantes_nome(str(vendor) + " " + str(produto))
    elif vendor:
        out |= _variantes_nome(vendor)
    for cpe in node.get("cpe") or []:
        out |= _variantes_cpe(cpe)
    for row in node.get("ranges") or []:
        if row.get("cpe"):
            out |= _variantes_cpe(row.get("cpe"))
        pacote = row.get("package") or {}
        if pacote.get("name"):
            out |= _variantes_nome(pacote.get("name"))
    return out


def _aliases_faixa(row: dict) -> set[str]:
    out: set[str] = set()
    if row.get("cpe"):
        out |= _variantes_cpe(row.get("cpe"))
    pacote = row.get("package") or {}
    if pacote.get("name"):
        out |= _variantes_nome(pacote.get("name"))
    return out


_TOKENS_GENERICOS = frozenset(
    "apache http https server core framework web www inc corp software system systems "
    "application app service services platform enterprise community edition org "
    "fedoraproject canonical oracle microsoft vmware cisco ibm netapp redhat".split()
)


def _tokens_produto(*nomes: Any) -> set[str]:
    """Tokens de família para CPE/pacote com nomes diferentes do produto.

    `Log4j2` e `log4j-core` viram `log4j`; `Spring Framework` e `spring-beans`
    viram `spring`. Tokens genéricos/de fornecedor não bastam para casar.
    """
    out: set[str] = set()
    for nome in nomes:
        texto = str(nome or "").replace("\\_", " ").replace("\\-", "-")
        for token in re.split(r"[^a-z0-9]+", texto.lower()):
            token = re.sub(r"\d+$", "", token)
            if len(token) >= 3 and token not in _TOKENS_GENERICOS:
                out.add(token)
    return out


def _nomes_faixa(row: dict) -> list[str]:
    nomes: list[str] = []
    if row.get("cpe"):
        p = _partes_cpe(row.get("cpe"))
        if len(p) > 4:
            nomes.extend([p[3].replace("\\_", " "), p[4].replace("\\_", " "),
                          p[3].replace("\\_", " ") + " " + p[4].replace("\\_", " ")])
    pacote = row.get("package") or {}
    if pacote.get("name"):
        nomes.append(str(pacote.get("name")))
    return nomes


def version_tuple(versao: str) -> tuple[int, ...]:
    """Mesma régua do E2/E4: números da versão, até seis componentes."""
    return tuple(int(x) for x in re.findall(r"\d+", str(versao or ""))[:6])


def range_verificavel(row: dict) -> bool:
    """Faixas GIT ou com `limit` não provam versão de release; não se acusa com elas."""
    tipo = str(row.get("range_type") or "").upper()
    if tipo not in ("", "ECOSYSTEM", "SEMVER"):
        return False
    return not row.get("limit")


def version_in_range(versao: str, row: dict) -> bool:
    """A versão está dentro da faixa? Aceita o formato do fixture e o do grafo.

    NVD usa `versionStartIncluding`/`versionEndExcluding`; o grafo unificado usa
    `introduced`/`fixed`/`last_affected` e `exact`. Sem versão detectada não há
    comparação possível: devolve False, e o chamador deve rotular como não
    verificável antes de chamar.
    """
    v = version_tuple(versao)
    if not v or not range_verificavel(row):
        return False
    if row.get("exact") and v != version_tuple(str(row["exact"])):
        return False
    for key, op in (
        ("versionStartIncluding", lambda limite: v >= limite),
        ("versionStartExcluding", lambda limite: v > limite),
        ("versionEndIncluding", lambda limite: v <= limite),
        ("versionEndExcluding", lambda limite: v < limite),
        ("introduced", lambda limite: v >= limite),
        ("introduced_exclusive", lambda limite: v > limite),
        ("fixed", lambda limite: v < limite),
        ("last_affected", lambda limite: v <= limite),
    ):
        if row.get(key) and not op(version_tuple(str(row[key]))):
            return False
    return True


_SIGMA_MAX = 5
_DET_MAX = 3
_LOG_MAX = 5
_CAPEC_MAX = 3
_TEC_MAX = 8


def resolve_path() -> str | None:
    """O graph.json a usar: `PROFANUS_KB` (ficheiro ou pasta), senão os caminhos por omissão.

    Quando `PROFANUS_KB` está definido, ele é o contrato: se o arquivo não existe,
    devolve None (análise degradada) em vez de cair num grafo de desenvolvimento
    que por acaso exista na máquina.
    """
    env = os.environ.get("PROFANUS_KB")
    if env:
        path = os.path.join(env, "graph.json") if os.path.isdir(env) else env
        return path if os.path.isfile(path) else None
    for c in [os.path.expanduser(p) for p in DEFAULT_PATHS]:
        path = os.path.join(c, "graph.json") if os.path.isdir(c) else c
        if os.path.isfile(path):
            return path
    return None


_SHARED: Any = "__unset__"


def _shared_query() -> Any:
    """O `kb_query.py` do proprio repositorio do grafo, se estiver la.

    A cell profanus-kb le o grafo por esse ficheiro; o motor importa a mesma
    `lastro()` daqui, para o numero do relatorio e o numero da cell nao poderem
    divergir. Sem o ficheiro (um deploy que leve so o graph.json) o motor usa a
    sua propria implementacao - ele nunca depende do repositorio estar completo.
    """
    global _SHARED
    if _SHARED != "__unset__":
        return _SHARED
    _SHARED = None
    path = resolve_path()
    if not path:
        return None
    candidato = os.path.join(os.path.dirname(os.path.abspath(path)), "kb_query.py")
    if not os.path.isfile(candidato):
        return None
    try:
        spec = importlib.util.spec_from_file_location("profanus_kb_query", candidato)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)  # type: ignore[union-attr]
        _SHARED = mod
    except Exception:  # noqa: BLE001 - um kb_query quebrado nao derruba o motor
        _SHARED = None
    return _SHARED


class KB:
    """O grafo em memória. Construído uma vez por processo (`KB.get()`)."""

    _me: "KB | None" = None
    _erro: str = ""

    def __init__(self, path: str) -> None:
        self.path = path
        with open(path, encoding="utf-8") as fh:
            raw = json.load(fh)
        self.meta: dict[str, Any] = raw.get("meta") or {}
        self.n: dict[str, dict] = {x["id"]: x for x in raw.get("nodes") or []}
        out: dict[tuple[str, str], list[str]] = defaultdict(list)
        inn: dict[tuple[str, str], list[str]] = defaultdict(list)
        for e in raw.get("edges") or []:
            out[(e["s"], e["rel"])].append(e["t"])
            inn[(e["t"], e["rel"])].append(e["s"])
        self._out = {k: sorted(set(v)) for k, v in out.items()}
        self._in = {k: sorted(set(v)) for k, v in inn.items()}
        self.edges = len(raw.get("edges") or [])
        # Raridade das palavras nos títulos das regras Sigma: casar "forgery" vale mais que casar
        # "server" (que aparece em dezenas de regras).
        df: dict[str, int] = defaultdict(int)
        for x in self.n.values():
            if x.get("type") == "sigma":
                for w in _tokens(str(x.get("label") or ""), str(x.get("path") or "")):
                    df[w] += 1
        self._df = df
        # Índice produto/alias -> CVEs, para o E2 não varrer 198 mil nós por componente.
        componentes: dict[str, set[str]] = defaultdict(set)
        for nid, node in self.n.items():
            if node.get("type") != "cve":
                continue
            for alias in _aliases_cve(node):
                componentes[alias].add(nid)
        self._componentes = {k: sorted(v) for k, v in componentes.items()}

    @classmethod
    def get(cls) -> "KB | None":
        if cls._me is None:
            path = resolve_path()
            if not path:
                return None
            try:
                cls._me = cls(path)
                cls._erro = ""
            except (OSError, ValueError) as exc:
                cls._erro = "grafo ilegível: " + str(exc)
                return None
        return cls._me

    @classmethod
    def reset(cls) -> None:
        cls._me = None
        cls._erro = ""

    @classmethod
    def erro(cls) -> str:
        return cls._erro

    # -- travessia -------------------------------------------------------

    def o(self, nid: str, rel: str) -> list[str]:
        return self._out.get((nid, rel), [])

    def i(self, nid: str, rel: str) -> list[str]:
        return self._in.get((nid, rel), [])

    def label(self, nid: str) -> str:
        return str(self.n.get(nid, {}).get("label") or nid)

    def pairs(self, ids: list[str], limit: int | None = None) -> list[tuple[str, str]]:
        ids = ids if limit is None else ids[:limit]
        return [(i, self.label(i)) for i in ids]

    def of_type(self, ids: list[str], typ: str) -> list[str]:
        return [i for i in ids if self.n.get(i, {}).get("type") == typ]

    # -- o que o relatório pergunta --------------------------------------

    def cwe(self, cwe_id: str, cve: str | None = None) -> dict[str, Any] | None:
        n = self.n.get(cwe_id)
        if not n or n.get("type") != "cwe":
            return None
        capecs = self.of_type(self.o(cwe_id, "AttackedBy"), "capec")
        tecs = sorted({t for c in capecs for t in self.of_type(self.o(c, "MapsTo"), "attack-tecnica")}
                       | set(self.of_type(self._bridge(cwe_id), "attack-tecnica")))
        # As arestas entram na técnica: regra/tática → Detects → técnica, controle → Mitigates →
        # técnica, contramedida D3FEND → Counters → técnica. Ler na direção errada dá zero.
        sig = [s for s in self.i_any(tecs, "Detects") if self.n.get(s, {}).get("type") == "sigma"]
        car = [s for s in self.i_any(tecs, "Detects") if self.n.get(s, {}).get("type") == "car"]
        det = self.of_type(self.i_any(tecs, "Detects"), "attack-detecao")
        logs = sorted({lg for d in det for lg in (self.n[d].get("logs") or [])})
        # Palavras da fraqueza (CWE + CAPEC): casam a regra Sigma e o controle NIST mais próximos, em
        # vez de mostrar o mais severo/alfabético.
        words = _tokens(str(n.get("label") or ""), *(self.label(c) for c in capecs))
        nist_ids = self.of_type(self.i_any(tecs, "Mitigates"), "nist-control")
        nist = sorted(self.pairs(nist_ids), key=lambda p: (
            -len(words & _tokens(p[1], str(self.n[p[0]].get("desc") or ""))),
            -sum(1 for t in tecs if p[0] in self.i(t, "Mitigates")), p[0]))
        d3 = self.pairs(self.of_type(self.i_any(tecs, "Counters"), "d3fend"), 4)
        mitig = self.pairs(self.of_type(self.i_any(tecs, "Mitigates"), "attack-mitigacao"), 4)
        low = (cve or "").lower()
        sigma = sorted(sig, key=lambda s: (-self._rarity(words, self.label(s), str(self.n[s].get("path") or ""))
                                            - (1000 if low and low in (self.label(s) + str(self.n[s].get("path"))).lower() else 0),
                                           0 if "/webserver_generic/" in str(self.n[s].get("path")) else 1,
                                           _LEVEL.get(str(self.n[s].get("level")), 9), s))
        return {
            "id": cwe_id, "name": n.get("label"), "abstraction": n.get("abstraction", ""),
            "mapping": n.get("mapping", ""), "top25": n.get("top25") or [],
            "kev_count": n.get("kev_count") or 0, "engine": bool(n.get("engine")),
            "mitigation": list(n.get("mitigation") or []), "detection_methods": list(n.get("detection") or []),
            "capec": self.pairs(capecs, _CAPEC_MAX), "techniques": self.pairs(tecs, _TEC_MAX),
            "sigma": self.pairs(sigma, _SIGMA_MAX), "sigma_total": len(sig), "car": self.pairs(car, _SIGMA_MAX),
            "det": self.pairs(det, _DET_MAX), "logs": logs[:_LOG_MAX],
            "nist": nist, "d3fend": d3, "attack_mitigations": mitig,
        }

    def _rarity(self, words: set[str], *names: str) -> int:
        """Quanto o nome da regra/controle casa com a fraqueza, pesado pela raridade da palavra
        (soma de 1000/df). Empate é sempre resolvido por id, então a ordem é determinística."""
        return sum(1000 // max(1, self._df.get(w, 1)) for w in words & _tokens(*names))

    def _bridge(self, cwe_id: str, depth: int = 8) -> list[str]:
        """Técnicas por que a fraqueza é explorada: a ponte `ExploitedAs` dela ou do ancestral mais
        próximo (CWE filho de CWE web também é web; o CAPEC 3.9 não mapeia XSS/SQLi/SSTI)."""
        seen, out, stack = {cwe_id}, set(self.o(cwe_id, "ExploitedAs")), [cwe_id]
        while stack and len(seen) < depth:
            for parent in self.o(stack.pop(), "ChildOf"):
                if parent in seen or parent not in self.n:
                    continue
                seen.add(parent)
                out.update(self.o(parent, "ExploitedAs"))
                stack.append(parent)
        return sorted(out)

    def o_any(self, ids: list[str], rel: str) -> list[str]:
        return self._any(ids, rel, self.o)

    def i_any(self, ids: list[str], rel: str) -> list[str]:
        return self._any(ids, rel, self.i)

    @staticmethod
    def _any(ids: list[str], rel: str, step) -> list[str]:
        seen: set[str] = set()
        for i in ids:
            seen.update(step(i, rel))
        return sorted(seen)

    def fix(self, cwe_id: str) -> str:
        """A correção a escrever no relatório, do detalhe do CWE para o genérico."""
        c = self.cwe(cwe_id)
        if not c:
            return ""
        if c["mitigation"]:
            return _sentence(c["mitigation"][0], 190)
        if c["attack_mitigations"]:
            return "Mitigação ATT&CK: " + ", ".join(f"{i} {n}" for i, n in c["attack_mitigations"][:2])
        return ""

    def technique(self, tid: str) -> dict[str, Any] | None:
        n = self.n.get(tid)
        if not n or n.get("type") != "attack-tecnica":
            return None
        det = self.i(tid, "Detects")
        return {
            "id": tid, "name": n.get("label"), "tactics": self.pairs(n.get("tactics") or []),
            "platforms": n.get("platforms") or [], "art_tests": n.get("art_tests") or 0,
            "sigma": self.pairs([s for s in det if self.n.get(s, {}).get("type") == "sigma"], _SIGMA_MAX),
            "sigma_count": int(n.get("sigma_rules") or 0),
            "car": self.pairs([s for s in det if self.n.get(s, {}).get("type") == "car"], _SIGMA_MAX),
            "det": self.pairs([s for s in det if self.n.get(s, {}).get("type") == "attack-detecao"], _DET_MAX),
            "logs": sorted({lg for d in self.of_type(det, "attack-detecao") for lg in (self.n[d].get("logs") or [])})[:_LOG_MAX],
            "nist": self.pairs(self.of_type(self.i(tid, "Mitigates"), "nist-control"), 6),
            "d3fend": self.pairs(self.of_type(self.i(tid, "Counters"), "d3fend"), 4),
            "software": [self.label(s) for s in self.i(tid, "Uses")][:6],
        }

    def cve(self, cve_id: str) -> dict[str, Any] | None:
        n = self.n.get(cve_id)
        if not n or n.get("type") != "cve":
            return None
        tools = [t for r in ("Exploits", "Scans", "Detects") for t in self.i(cve_id, r)]
        return {
            "id": cve_id, "name": n.get("label"), "vendor": n.get("vendor", ""), "product": n.get("product", ""),
            "kev": bool(n.get("kev")), "kev_added": n.get("kev_added", ""), "ransomware": bool(n.get("ransomware")),
            "epss": n.get("epss"), "epss_pct": n.get("epss_pct"), "cvss": n.get("cvss"),
            "maturity": n.get("exploit_maturity", ""), "cwe": self.pairs(self.o(cve_id, "HasWeakness")),
            "tools": self.pairs(tools, 8), "nuclei": bool(n.get("nuclei")),
            "cpe": list(n.get("cpe") or []), "ranges": list(n.get("ranges") or []),
            "version_source": n.get("version_source", ""),
            "version_checked_at": n.get("version_checked_at", ""),
        }

    def cves_for_component(self, nome: str, aliases: tuple[str, ...] | list[str] = ()) -> list[str]:
        """CVEs cujo produto/CPE/pacote casa exatamente com o componente (ou alias)."""
        wanted = _variantes_nome(nome, *aliases)
        if not wanted:
            return []
        hit: set[str] = set()
        for alias in wanted:
            hit.update(self._componentes.get(alias, []))
        return sorted(hit)

    def ranges_for_component(self, cve_id: str, nome: str,
                             aliases: tuple[str, ...] | list[str] = ()) -> list[dict]:
        """Só as faixas que falam do componente; não mistura CPE de outro produto."""
        node = self.n.get(cve_id) or {}
        if node.get("type") != "cve":
            return []
        wanted = _variantes_nome(nome, *aliases)
        if not wanted:
            return []
        tokens = _tokens_produto(nome, *aliases)
        out = []
        for row in node.get("ranges") or []:
            aliases_faixa = _aliases_faixa(row)
            # Faixa sem CPE/pacote só pode ser genérica do próprio nó. Se o
            # nome difere (Log4j2 vs log4j-core), um token de família não
            # genérico ainda permite ligar o CVE ao componente certo.
            if not aliases_faixa or aliases_faixa & wanted:
                out.append(row)
            elif tokens and tokens & _tokens_produto(*_nomes_faixa(row)):
                out.append(row)
        return out

    def version_state(self, cve_id: str, nome: str, versao: str,
                      aliases: tuple[str, ...] | list[str] = ()) -> tuple[str, list[dict]]:
        """Estado do CVE para a versão observada, sem acusar por ausência de dados.

        `afetado` (dentro de ao menos uma faixa aplicável), `fora_da_faixa`
        (há faixas aplicáveis e nenhuma contém a versão) ou `nao_verificavel`
        (sem faixa aplicável, sem versão ou só faixa não comparável).
        """
        ranges = self.ranges_for_component(cve_id, nome, aliases)
        if not ranges or not version_tuple(versao):
            return "nao_verificavel", ranges
        uteis = [r for r in ranges if range_verificavel(r)]
        if not uteis:
            return "nao_verificavel", ranges
        dentro = [r for r in uteis if version_in_range(versao, r)]
        if dentro:
            return "afetado", dentro
        return "fora_da_faixa", ranges

    def product(self, vendor: str, product: str) -> list[str]:
        """CVEs do KEV cujo vendor/product batem (igual ou por substring, sem distinguir maiúsculas)."""
        v, p = (vendor or "").strip().lower(), (product or "").strip().lower()
        if not p:
            return []
        hit = []
        for nid, n in self.n.items():
            if n.get("type") != "cve":
                continue
            nv, np_ = str(n.get("vendor", "")).lower(), str(n.get("product", "")).lower()
            if (not v or v in nv or nv in v) and (p == np_ or p in np_ or np_ in p):
                hit.append(nid)
        return sorted(hit, reverse=True)

    def prova(self, nid: str, rel: str = "Cita") -> list[str]:
        """Citacoes de um no, a mais forte primeiro.

        Forte = trecho com `fonte` e `sha256` (registro oficial do NVD, noticia
        carimbada com hash do documento). Fraca = so o caminho de um ficheiro
        local. Quem cita usa a primeira: sem esta ordem um template do nuclei
        aparecia antes do registro do NVD.
        """

        shared = _shared_query()
        if shared is not None:
            try:
                # a ordem da prova e uma so, e vive no kb_query.py do grafo
                return shared.prova_ids(self.n, self._out, self._in, nid, rel)
            except Exception:  # noqa: BLE001 - cai para a ordenacao local
                pass

        def peso(t: str) -> tuple[int, str]:
            n = self.n.get(t) or {}
            return (0 if (n.get("fonte") and n.get("sha256")) else 1, t)

        return sorted(self.o(nid, rel) or [], key=peso)

    def lastro(self, cwe_id: str) -> dict[str, Any]:
        """Quanta prova REAL sustenta uma classe de ataque.

        As 33 classes que o motor emite nao sao equivalentes: CWE-918 tem 183
        CVEs com 26 exploradas no mundo real; CWE-614 tem 11 e nenhuma. Sem isto
        o relatorio trata as duas como se valessem o mesmo.

        Conta o que o grafo consegue citar: CVEs classificadas nessa CWE, quantas
        estao no KEV (exploradas de facto), relatos de HackerOne e CAPECs ligados.
        Nao infere nada: cada numero e uma travessia de aresta.
        """
        shared = _shared_query()
        if shared is not None:
            try:
                # mesmas estruturas que o kb_query espera: nos, saida e entrada
                # indexadas por (id, relacao).
                return shared.lastro(self.n, self._out, self._in, cwe_id)
            except Exception:  # noqa: BLE001 - cai para a implementacao local
                pass
        cves = [x for x in self.i(cwe_id, "HasWeakness")
                if (self.n.get(x) or {}).get("type") == "cve"]
        relatos = [x for x in self.i(cwe_id, "HasWeakness")
                   if (self.n.get(x) or {}).get("type") == "h1-relato"]
        capecs = self.o(cwe_id, "AttackedBy") or []
        exploradas = sum(1 for c in cves if (self.n.get(c) or {}).get("kev"))
        trechos = len(self.o(cwe_id, "Cita") or [])
        if exploradas >= 5:
            nivel = "forte"
        elif exploradas >= 1:
            nivel = "media"
        elif cves or relatos or capecs:
            nivel = "fraca"
        else:
            nivel = "sem caso"
        return {"cwe": cwe_id, "cves": len(cves), "exploradas": exploradas,
                "relatos": len(relatos), "capecs": len(capecs),
                "trechos": trechos, "nivel": nivel}

    def summary(self) -> dict[str, Any]:
        # `nodes` fica com o total, para quem quiser o tamanho do ficheiro.
        return {"path": self.path, "nodes": len(self.n), "edges": self.edges,
                "conhecimento": int(self.meta.get("nos_conhecimento") or len(self.n)),
                "trechos": int(self.meta.get("trechos_citados") or 0),
                "meta": {k: v for k, v in self.meta.items() if isinstance(v, (str, int, float))}}


_LEVEL = {"critical": 0, "high": 1, "medium": 2, "low": 3, "informational": 4}

_META_KEY = "_meta"


def _cli(argv: list[str]) -> None:
    kb = KB.get()
    if kb is None:
        print("sem graph.json: defina PROFANUS_KB ou clone o profanus-kb")
        return
    if not argv or argv[0] in ("--info", "-i"):
        print(json.dumps(kb.summary(), ensure_ascii=False, indent=1))
        return
    q = argv[0].upper()
    out: Any
    if q.startswith("CWE-"):
        out = kb.cwe(q) and {**kb.cwe(q), "fix": kb.fix(q)}  # type: ignore[dict-item]
    elif q.startswith("CVE-"):
        out = kb.cve(q)
    elif q.startswith("T") and q[1:].isdigit():
        out = kb.technique(q)
    else:
        out = {"product": kb.product(argv[0], " ".join(argv[1:]) or argv[0])}
    print(json.dumps(out, ensure_ascii=False, indent=1, sort_keys=True))


if __name__ == "__main__":
    import sys

    _cli(sys.argv[1:])
