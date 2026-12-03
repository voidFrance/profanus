"""Portões anti-falso-positivo (PLANO-ENGINE §5). Funções puras: (ok, reason).

ok=True significa: o achado sobrevive a este portão.
"""
from __future__ import annotations

import hashlib
import os
import re
from typing import Any, Callable, Iterable

from . import netguard

Probe = Callable[[str], tuple[int, str]]


def _digest(body: str) -> str:
    return hashlib.sha256(body.encode("utf-8", "replace")).hexdigest()[:16]


def http_probe(timeout: int = 20) -> Probe:
    """Probe por omissão: GET com User-Agent próprio; devolve (status, corpo).

    Uma só resolução, com o IP fixado (netguard.open_pinned); redirects não são seguidos:
    um 3xx é a resposta. Alvo interno ou DNS fora do escopo: (0, "").
    """
    def _p(url: str) -> tuple[int, str]:
        try:
            status, _hdrs, payload = netguard.open_pinned(
                url, timeout=timeout, headers={"User-Agent": "profanus/0.1"})
        except netguard.SsrfBlocked:
            return 0, ""
        return status, payload.decode("utf-8", "replace")
    return _p


def _with_payload(url: str, payload: str) -> str:
    if not payload:
        return url
    sep = "&" if "?" in url else "?"
    return url + sep + payload.lstrip("?&")


# 1. baseline ---------------------------------------------------------------
def baseline_diff(url: str, payload: str = "", probe: Probe | None = None) -> tuple[bool, str]:
    """A resposta com payload tem de diferir da baseline sem payload (2 amostras)."""
    if not payload:
        return True, "sem payload: portão não aplicável"
    p = probe or http_probe()
    try:
        s1, b1 = p(url)
        s2, b2 = p(url)
        sp, bp = p(_with_payload(url, payload))
    except Exception as e:                                       # noqa: BLE001
        return False, "probe falhou: " + repr(e)[:80]
    if _digest(b1) != _digest(b2) or s1 != s2:
        return False, "baseline instável (" + str(s1) + "/" + str(s2) + ")"
    if sp == s1 and _digest(bp) == _digest(b1):
        return False, "resposta igual à baseline: reflexo inócuo ou 200 genérico"
    return True, "difere da baseline (status " + str(s1) + "->" + str(sp) + ")"


# 2. OAST -------------------------------------------------------------------
def oast_confirmed(candidate: Any, callbacks: Iterable[dict] | None) -> tuple[bool, str]:
    token = getattr(candidate, "oast_token", "") or ""
    if not token:
        return True, "não cego: portão não aplicável"
    for cb in callbacks or []:
        if token in str(cb.get("full-id", "")) or token == str(cb.get("unique-id", "")):
            return True, "callback recebido de " + str(cb.get("remote-address", "?"))
    return False, "sem callback para o token " + token


# 3. faixa CPE --------------------------------------------------------------
def _vtuple(v: str) -> tuple[int, ...]:
    return tuple(int(x) for x in re.findall(r"\d+", v or "")[:6])


def _in_row(version: str, row: dict) -> bool:
    v = _vtuple(version)
    if not v:
        return False
    if row.get("exact") and _vtuple(str(row["exact"])) != v:
        return False
    for key, ok in (("versionStartIncluding", lambda c: v >= c), ("versionStartExcluding", lambda c: v > c),
                    ("versionEndIncluding", lambda c: v <= c), ("versionEndExcluding", lambda c: v < c)):
        if row.get(key) and not ok(_vtuple(str(row[key]))):
            return False
    return True


def cpe_range_ok(component: Any, cve: str, rows: Iterable[dict] | None) -> tuple[bool, str]:
    if not cve:
        return True, "sem CVE: portão não aplicável"
    version = getattr(component, "version", "") if not isinstance(component, dict) else component.get("version", "")
    match = [r for r in (rows or []) if r.get("cve") == cve]
    if not match:
        return False, "sem faixa conhecida para " + cve
    for r in match:
        if _in_row(version, r):
            return True, "versão " + version + " dentro da faixa de " + cve
    return False, "versão " + (version or "?") + " fora da faixa de " + cve


# 4. alcançabilidade --------------------------------------------------------
def reachable(candidate: Any) -> tuple[bool, str]:
    r = getattr(candidate, "reachability", "") or ""
    if r == "proved":
        return True, "provado no alvo"
    if r == "exposed":
        return True, "componente no caminho de execução exposto"
    if r == "dependency-only":
        return False, "só dependência: informativo, não achado"
    return False, "alcançabilidade não demonstrada"


# 5. reprodutibilidade ------------------------------------------------------
def reproduces(candidate: Any, probe: Probe | None = None, n: int = 2) -> tuple[bool, str]:
    ev = getattr(candidate, "evidence", {}) or {}
    path = ev.get("response_path") or ev.get("evidence_path")
    url = getattr(candidate, "endpoint", "") or ""
    if not path or not os.path.exists(path):
        return False, "sem evidência guardada"
    if probe is None:
        return True, "evidência em ficheiro: " + os.path.basename(path)
    if not url:
        return True, "evidência em ficheiro (sem endpoint para re-executar)"
    digests = set()
    for _ in range(max(2, n)):
        try:
            s, b = probe(url)
        except Exception as e:                                   # noqa: BLE001
            return False, "re-execucao falhou: " + repr(e)[:60]
        digests.add((s, _digest(b)))
    if len(digests) == 1:
        return True, str(n) + "/" + str(n) + " com resposta igual"
    return False, "resposta instável entre execuções"


# 6. dedup ------------------------------------------------------------------
def dedup(candidate: Any, seen: Iterable[str] | dict | None) -> tuple[bool, str]:
    k = candidate.key() if hasattr(candidate, "key") else str(candidate)
    known = list(seen.keys()) if isinstance(seen, dict) else list(seen or [])
    if k in known:
        return False, "duplicado de " + k
    return True, "chave inédita " + k


# 7. supressão versionada ---------------------------------------------------
def suppressed(candidate: Any, suppress_list: Iterable[dict] | None) -> tuple[bool, str]:
    k = candidate.key() if hasattr(candidate, "key") else str(candidate)
    for s in suppress_list or []:
        if s.get("dedup_key") and s.get("dedup_key") == k:
            return False, "suprimido até " + str(s.get("until", "?")) + ": " + str(s.get("reason", ""))
    return True, "não suprimido"
