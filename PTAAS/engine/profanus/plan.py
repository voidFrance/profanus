"""E1.5 — o plano de ataque.

O E1 descobre entre centenas e milhares de endpoints; o E3 antigo testava tres URLs.
Aqui o que foi descoberto vira trabalho: uma unidade por (endpoint, param, classe), com
pontuacao e orcamento. O perfil decide quantas unidades cabem, para o scan ser barato,
previsivel e retomavel.

Tambem e aqui que vive a honestidade do relatorio: a lista de classes conhecidas, com a
fase que ainda a nao implementa, para o cliente ver "Nao testado" em vez de "Passou".
"""
from __future__ import annotations

import re

from . import scope as scope_mod
from .contract import AttackUnit, CoverageRow

PROFILES: dict[str, dict[str, int]] = {
    "quick": {
        "endpoints": 30, "params_per_endpoint": 2, "reflect": 40, "redirect": 10,
        "xss": 20, "sqli_error": 20, "sqli_bool": 15, "sqli_time": 4, "ssti": 20,
        "lfi": 10, "crlf": 10, "ssrf": 8, "cmdi": 8,
    },
    "standard": {
        "endpoints": 200, "params_per_endpoint": 10, "reflect": 300, "redirect": 40,
        "xss": 80, "sqli_error": 60, "sqli_bool": 50, "sqli_time": 15, "ssti": 60,
        "lfi": 30, "crlf": 40, "ssrf": 20, "cmdi": 20,
    },
    "deep": {
        "endpoints": 2000, "params_per_endpoint": 50, "reflect": 3000, "redirect": 300,
        "xss": 600, "sqli_error": 400, "sqli_bool": 300, "sqli_time": 80, "ssti": 400,
        "lfi": 200, "crlf": 300, "ssrf": 120, "cmdi": 120,
    },
}

# nomes de parametros que apontam para um destino (a classe com melhor razao esforco/prova)
REDIRECT_HINT = re.compile(
    r"(?i)^(url|uri|link|next|nexturl|return|returnurl|ret|returl|redirect|redirect_uri|redir|"
    r"dest|destination|target|continue|goto|out|callback|cb|r|to|from|view|path|ref|referer)$")

# (classe, fase, nota quando ainda nao esta implementada)
CLASSES: list[tuple[str, str, str]] = [
    ("headers", "F0", ""),
    ("cors", "F0", ""),
    ("cookies", "F0", ""),
    ("reflect", "F0", ""),
    ("redirect", "F0", ""),
    ("xss", "F1", ""),
    ("sqli", "F1", ""),
    ("ssti", "F1", ""),
    ("lfi", "F1", ""),
    ("crlf", "F1", ""),
    ("ssrf", "F1", ""),
    ("xxe", "F1", "sem upload/XML nesta superficie"),
    ("cmdi", "F1", ""),
    ("nosqli", "F1", "fase F1 (precisa de corpo JSON; sem endpoint JSON observado)"),
    ("upload", "F1", "fase F1 (precisa de formulario multipart)"),
    ("idor", "F2", ""),
    ("bfla", "F2", ""),
    ("jwt", "F2", ""),
    ("csrf", "F2", ""),
    ("bypass403", "F2", ""),
    ("graphql", "F2", ""),
    ("massassign", "F2", ""),
    ("reset", "F2", ""),
    ("ratelimit", "F2", ""),
    ("enum", "F2", ""),
    ("domxss", "F3", "fase F3 (etapa e3c; opt-in no plano)"),
    ("race", "F3", ""),
    ("logic", "F3", ""),
]


def profile_of(ctx) -> dict[str, int]:
    name = str(getattr(ctx.limits, "profile", "standard") or "standard").lower()
    return PROFILES.get(name, PROFILES["standard"])


# nomes de parametros que apontam para um URL (SSRF) e para um ficheiro (LFI)
SSRF_HINT = re.compile(
    r"(?i)^(url|uri|url2|link|target|host|hostname|domain|dest|destination|redirect|redirect_uri|"
    r"redir|next|path|image|img|fetch|feed|src|source|webhook|proxy|site|page|return|"
    r"endpoint|api|callback|cb|server|remote|load|open|resource|ref|from)$")
LFI_HINT = re.compile(r"(?i)^(file|filename|path|filepath|page|pageurl|template|view|doc|document|"
                      r"dir|folder|include|lang|language|load|read|show|download|img|image|src)$")


def ssrf_param(name: str) -> bool:
    return bool(SSRF_HINT.match((name or "").strip()))


def lfi_param(name: str) -> bool:
    return bool(LFI_HINT.match((name or "").strip()))


def redirect_param(name: str) -> bool:
    return bool(REDIRECT_HINT.match((name or "").strip()))


def _params(obs) -> list[str]:
    return [p for p in (obs.data.get("params") or []) if isinstance(p, str) and p]


def _scope_of(ctx) -> dict | None:
    """O scope do run (posto em `ctx.state['scope']` pelo CLI), se houver."""
    state = getattr(ctx, "state", None)
    if isinstance(state, dict) and isinstance(state.get("scope"), dict):
        return state["scope"]
    sc = getattr(ctx, "scope", None)
    return sc if isinstance(sc, dict) else None


def build(ctx, bases: list[str], endpoints: list) -> list[AttackUnit]:
    """Materializa o plano: reflect para todos os params, redirect para os que apontam a destino.

    O scope manda: `methods` exige GET (o plano inteiro e GET) e `exclusions` tira classes
    e caminhos. Sem scope (bench/testes) o plano e o de sempre.
    """
    conf = profile_of(ctx)
    sc = _scope_of(ctx)
    # Todas as unidades do plano sao executadas com GET. Sem GET no scope nao ha plano:
    # as etapas nao podem trocar o verbo para contornar a autorizacao.
    if not scope_mod.method_allowed(sc, "GET"):
        return []

    def cls_ok(cls: str) -> bool:
        return scope_mod.class_allowed(sc, cls)

    def url_ok(url: str) -> bool:
        return scope_mod.url_allowed(sc, url)

    units: list[AttackUnit] = []
    # config: uma unidade por host (headers/cors/cookies saem do mesmo GET)
    for base in bases:
        if not url_ok(base):
            continue
        for cls in ("headers", "cors", "cookies"):
            if cls_ok(cls):
                units.append(AttackUnit(endpoint=base, cls=cls, score=1.0, source="e0", budget=2))

    budget = int(getattr(ctx.limits, "units_max", 0) or 0)
    usable = [e for e in endpoints
              if _params(e) and url_ok(str(e.data.get("url") or ""))]
    # um endpoint que o E1 ja viu 404/410 nao gasta pedido; um 200 tem prioridade
    live = [e for e in usable if int(e.data.get("status") or 0) not in (404, 410)]
    usable = live or usable
    usable.sort(key=lambda e: (0 if int(e.data.get("status") or 0) == 200 else 1,
                               -len(_params(e)), str(e.data.get("url") or "")))
    if budget <= 0:
        usable = usable[: int(conf["endpoints"])]
    n_reflect = n_redirect = 0
    used: dict[str, int] = {}

    def add(url: str, source: str, cls: str, flavor: str, param: str, score: float,
            budget: int) -> None:
        if not cls_ok(cls):
            return
        cap = int(conf.get(flavor, 0) or 0)
        if used.get(flavor, 0) >= cap:
            return
        units.append(AttackUnit(endpoint=url, cls=cls, flavor=flavor, param=param,
                                score=round(score, 3), source=source, budget=budget))
        used[flavor] = used.get(flavor, 0) + 1

    for ep in usable:
        url = str(ep.data.get("url") or "")
        if not url:
            continue
        source = str(ep.data.get("source") or "")
        params = _params(ep)[: int(conf["params_per_endpoint"])]
        for i, p in enumerate(params):
            rank = 0.5 - i * 0.01
            if cls_ok("reflect") and n_reflect < int(conf["reflect"]):
                add(url, source, "reflect", "reflect", p, rank, 1)
                n_reflect += 1
            if cls_ok("redirect") and redirect_param(p) and n_redirect < int(conf["redirect"]):
                add(url, source, "redirect", "redirect", p, 0.9, 3)
                n_redirect += 1
            # F1: as classes de injectcao. Cada uma com o seu orcamento e o seu cap por perfil.
            add(url, source, "xss", "xss", p, rank + 0.2, 3)
            add(url, source, "sqli", "sqli_error", p, rank + 0.1, 4)
            add(url, source, "sqli", "sqli_bool", p, rank, 6)
            add(url, source, "sqli", "sqli_time", p, rank - 0.2, 6)
            add(url, source, "ssti", "ssti", p, rank + 0.05, 5)
            add(url, source, "cmdi", "cmdi", p, rank, 4)
            add(url, source, "crlf", "crlf", p, rank - 0.1, 2)
            if ssrf_param(p):
                add(url, source, "ssrf", "ssrf", p, rank + 0.3, 2)
            if lfi_param(p):
                add(url, source, "lfi", "lfi", p, rank + 0.25, 4)
    if budget > 0:
        # Orcamento: as classes de configuracao sao de graca, e o resto e repartido por classe
        # (round-robin pela melhor pontuacao). Um orcamento pequeno tem de testar muitas
        # classes, nao gastar tudo na primeira — a matriz de cobertura depende disso.
        groups = ("headers", "cors", "cookies")
        head = [u for u in units if u.cls in groups]
        by_cls: dict[str, list[AttackUnit]] = {}
        for u in sorted([u for u in units if u.cls not in groups], key=lambda u: -u.score):
            by_cls.setdefault(u.cls, []).append(u)
        keep: list[AttackUnit] = []
        while len(keep) < budget and any(by_cls.values()):
            for cls in list(by_cls):
                if len(keep) >= budget:
                    break
                if by_cls[cls]:
                    keep.append(by_cls[cls].pop(0))
        units = head + keep
    return units


def merge_rows(old: list[CoverageRow], new: list[CoverageRow]) -> list[CoverageRow]:
    """As linhas novas substituem as da mesma classe; tudo o resto fica como estava.

    O E3 da a matriz das classes de injectcao; o E3b so tem o direito de reescrever as
    linhas das classes que ele proprio corre. Sem isto, correr o E3b apagava o E3.
    """
    by = {r.cls: r for r in (old or [])}
    for r in (new or []):
        by[r.cls] = r
    order = [c for c, _p, _n in CLASSES]
    return [by[c] for c in order if c in by] + [r for c, r in by.items() if c not in order]


def rows(units: list[AttackUnit], executed: dict[str, int], failed: dict[str, int],
         notes: dict[str, str] | None = None) -> list[CoverageRow]:
    """Matriz de cobertura: por classe, quantas unidades havia, quantas correram, quantas acharam."""
    notes = notes or {}
    applicable = {cls: 0 for cls, _phase, _na in CLASSES}
    for u in units:
        applicable[u.cls] = applicable.get(u.cls, 0) + 1
    out: list[CoverageRow] = []
    for cls, phase, na in CLASSES:
        app = applicable.get(cls, 0)
        tested = int(executed.get(cls, 0))
        if na and tested == 0 and app == 0:
            out.append(CoverageRow(cls=cls, applicable=0, tested=0, failed=0, na=na))
            continue
        out.append(CoverageRow(cls=cls, applicable=app, tested=tested,
                               failed=int(failed.get(cls, 0)), note=notes.get(cls, "")))
    return out
