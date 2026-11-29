"""Descoberta de parametros — o papel do arjun, sem arjun.

Um endpoint sem um unico `?param` e um endpoint sem superficie: o E3 nao tem onde injectar.
O gau resolve isso quando ha historico; quando nao ha, resta adivinhar — e adivinhar bem
nao e mandar 5.000 nomes: e mandar os nomes que as apps usam, e so acreditar naqueles em
que a resposta MUDA por causa do nome.

O criterio (o mesmo espirito do Witness):
  1. linha de base do endpoint, duas vezes — se a pagina varia sozinha, o teste aperta;
  2. `?nome=zqx<hex>` para cada nome da lista;
  3. um nome conta se a resposta diferir (status, tamanho fora da tolerancia, ou o marcador
     aparecer no corpo) e se uma SEGUNDA amostra disser o mesmo. Uma diferenca que nao
     repete e ruido, e ruido no E3 vira falso positivo.

O orcamento manda: so no perfil deep, com tecto de endpoints por host e de nomes por
endpoint, e com o prazo do run a cortar (o que ficou de fora vai para a cobertura).
"""
from __future__ import annotations

import hashlib
import secrets
import urllib.parse

# Os nomes que aparecem em apps a serio, ordenados pelo que da dinheiro.
WORDS: tuple[str, ...] = (
    "id", "page", "q", "s", "search", "query", "file", "filename", "path", "url",
    "uri", "link", "next", "redirect", "return", "ref", "lang", "language", "locale",
    "category", "cat", "type", "view", "action", "do", "op", "mode", "user", "username",
    "email", "name", "item", "product", "sku", "code", "token", "key", "api_key",
    "format", "output", "debug", "test", "sort", "order", "limit", "offset", "start",
    "end", "date", "from", "to", "year", "month", "day", "size", "width", "height",
    "image", "img", "src", "source", "template", "theme", "css", "js", "callback",
)

CAP_ENDPOINTS = {"quick": 0, "standard": 0, "deep": 12}
PER_ENDPOINT = 60
TOLERANCE = 0.01          # 1% de variacao de tamanho e ruido, nao sinal
MIN_TOL = 12


def _mark() -> str:
    return "zqx" + secrets.token_hex(3)


def with_param(url: str, name: str, value: str) -> str:
    """Acrescenta (ou troca) o parametro, sem estragar o resto do URL."""
    parts = urllib.parse.urlsplit(url)
    q = [(k, v) for k, v in urllib.parse.parse_qsl(parts.query, keep_blank_values=True)
         if k != name]
    q.append((name, value))
    return urllib.parse.urlunsplit((parts.scheme, parts.netloc, parts.path,
                                    urllib.parse.urlencode(q), parts.fragment))


def existing(url: str) -> set[str]:
    return {k for k, _ in urllib.parse.parse_qsl(urllib.parse.urlsplit(url).query,
                                                  keep_blank_values=True)}


def digest(body: str) -> str:
    return hashlib.sha256(body.encode("utf-8", "replace")).hexdigest()[:16]


def differs(base: tuple[int, int, str], cur: tuple[int, int, str],
            tol_bytes: int = MIN_TOL) -> bool:
    """(status, len, sha) — o que faz uma resposta ser outra resposta.

    `tol_bytes` e absoluto e ja vem com a deriva medida no proprio endpoint: uma pagina
    que muda de tamanho sozinha nao pode acusar todos os nomes.
    """
    bs, bl, bhash = base
    cs, cl, chash = cur
    if bs != cs:
        return True
    if bhash != chash and abs(cl - bl) > tol_bytes:
        return True
    return False


def discover(url: str, fetch, names=WORDS, per_endpoint: int = PER_ENDPOINT,
             deadline: float = 0.0, clock=None, tolerance: float = TOLERANCE,
             skip: set[str] | None = None) -> tuple[list[str], dict]:
    """Os nomes que mudam a resposta deste endpoint. `fetch(url) -> (status, body)`.

    Devolve (nomes, detalhe) — o detalhe e a evidencia: quantos pedidos, quantas
    candidatas, quantas confirmadas, o que ficou cortado pelo prazo.
    """
    import time as _time
    now = clock or _time.time
    skip = set(skip or set()) | existing(url)
    detail: dict = {"url": url, "requests": 0, "base": None, "candidates": [],
                    "confirmed": [], "cut": 0}
    a = fetch(url)
    b = fetch(url)
    detail["requests"] += 2
    if not a or not a[0] or not b or not b[0]:
        detail["why"] = "sem resposta na linha de base"
        return [], detail
    body = a[1] or ""
    base = (int(a[0]), len(body), digest(body))
    drift = abs(len(a[1] or "") - len(b[1] or ""))
    unstable = drift > MIN_TOL
    tol = max(MIN_TOL, int(base[1] * tolerance), int(drift * 2))
    detail["base"] = {"status": base[0], "len": base[1], "sha": base[2], "drift": drift,
                      "tol": tol, "unstable": unstable}
    mark = _mark()
    todo = [n for n in names if n not in skip][:per_endpoint]
    first: list[tuple[str, tuple[int, int, str], bool]] = []
    for name in todo:
        if deadline and now() > deadline:
            detail["cut"] = len(todo) - len(first)
            break
        status, raw = fetch(with_param(url, name, mark))[:2]
        detail["requests"] += 1
        cur = (int(status or 0), len(raw or ""), digest(raw or ""))
        reflected = mark in (raw or "")
        if unstable:
            # Numa pagina que muda de tamanho sozinha, tamanho nao e prova: so conta o
            # proprio valor a voltar, ou um status diferente.
            if reflected or cur[0] != base[0]:
                first.append((name, cur, reflected))
            continue
        if reflected or differs(base, cur, tol):
            first.append((name, cur, reflected))
    detail["candidates"] = [n for n, _c, _r in first]
    confirmed: list[str] = []
    for name, cur, reflected in first:
        if deadline and now() > deadline:
            break
        status, raw = fetch(with_param(url, name, mark))[:2]
        detail["requests"] += 1
        again = (int(status or 0), len(raw or ""), digest(raw or ""))
        if reflected and mark in (raw or ""):
            confirmed.append(name)                       # o proprio valor voltou: nao ha duvida
            continue
        if cur[0] != base[0]:
            if again[0] == cur[0]:
                confirmed.append(name)                   # o status mudou e repete
            continue
        # O delta tem de REPETIR. Uma pagina que deriva sozinha da um delta diferente a
        # cada pedido, e e assim que se distingue um parametro de uma pagina aleatoria.
        d1 = cur[1] - base[1]
        d2 = again[1] - base[1]
        if abs(d1) > tol and abs(d1 - d2) <= max(tol, MIN_TOL):
            confirmed.append(name)
    detail["confirmed"] = confirmed
    return confirmed, detail


def targets(endpoints, profile: str = "standard") -> list[str]:
    """Que endpoints vale a pena adivinhar: vivos, sem parametros, por status."""
    cap = CAP_ENDPOINTS.get((profile or "standard").lower(), 0)
    if cap <= 0:
        return []
    out: list[str] = []
    for obs in endpoints:
        data = getattr(obs, "data", {}) or {}
        url = str(data.get("url") or "")
        if not url or data.get("params") or "?" in url:
            continue
        if int(data.get("status") or 0) in (404, 410, 0):
            continue
        if url not in out:
            out.append(url)
    return out[:cap]
