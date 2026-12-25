"""E3d — a corrida (F3). Etapa propria porque a contabilidade e outra.

O E3 conta (endpoint, param, classe); o E3d conta ESTADO: um recurso que muda, N pedidos
identicos em lockstep, e o valor lido depois. Sem `surface.race` no intake a etapa diz
"nao testado" em vez de aparecer limpa.

O testemunho e o GET do estado ("o contador subiu menos do que N") e o controlo e o GET do
recurso irmao com lock ("subiu exactamente N"). Se o irmao tambem perder incrementos, o
alvo perde sozinho e a corrida nao explica nada — o achado cai.
"""
from __future__ import annotations

import hashlib
import json
import time
import urllib.parse

from .. import netguard, race as race_mod, scope as scope_mod, witness
from ..contract import Candidate, Coverage, CoverageRow, StageResult, Witness, write_evidence
from ..plan import merge_rows


def _u(value: str, base: str) -> str:
    return (value or "").replace("{base}", (base or "").rstrip("/"))


def _scope(ctx) -> dict | None:
    state = getattr(ctx, "state", None)
    sc = state.get("scope") if isinstance(state, dict) else None
    return sc if isinstance(sc, dict) else None


def _n(value) -> int:
    """N da corrida: sempre 2..50, mesmo que o intake peca 1 ou 1000."""
    try:
        asked = int(value or 8)
    except (TypeError, ValueError):
        asked = 8
    return min(50, max(2, asked))


def _check_method(ctx, method: str) -> None:
    if not scope_mod.method_allowed(_scope(ctx), method):
        raise scope_mod.MethodNotAllowed(method)


def _check_url(ctx, url: str) -> None:
    """Valida uma URL da corrida no ponto unico de rede antes de qualquer socket."""
    if not url:
        return
    if url.startswith("-"):
        raise netguard.SsrfBlocked("url invalida: " + url[:120])
    try:
        parts = urllib.parse.urlsplit(url)
        port = parts.port or (443 if (parts.scheme or "").lower() == "https" else 80)
    except ValueError as exc:
        raise netguard.SsrfBlocked("url invalida: " + url[:120]) from exc
    if (parts.scheme or "").lower() not in ("http", "https") or not parts.hostname:
        raise netguard.SsrfBlocked("esquema ou host invalido: " + url[:120])
    sc = _scope(ctx)
    if sc is not None:
        host = (parts.hostname or "").lower()
        if not scope_mod.host_allowed(sc, host):
            raise netguard.SsrfBlocked("host fora do escopo: " + host)
        if sc.get("ports") and port not in sc["ports"]:
            raise netguard.SsrfBlocked("porta fora do escopo: %d" % port)
        if not scope_mod.url_allowed(sc, url):
            raise netguard.SsrfBlocked("url excluida pelo escopo: " + url[:120])
    netguard.assert_public_url(url)


def _count(http, url: str, pat: str, timeout: int) -> int | None:
    r = witness.fetch({"method": "GET", "url": url}, http, timeout)
    import re
    m = re.search(pat, r.get("text") or "")
    return int(m.group(1)) if m else None


def _rows(na: str, tested: int = 0, failed: int = 0, note: str = "") -> list[CoverageRow]:
    if na:
        return [CoverageRow(cls="race", na=na)]
    return [CoverageRow(cls="race", applicable=1, tested=tested, failed=failed, note=note)]


def probe(ctx, base: str, spec: dict, http, timeout: int) -> Candidate | None:
    """Uma corrida: dispara N em lockstep, le o estado, e exige o controlo no recurso irmao."""
    url = _u(str(spec.get("url") or ""), base)
    state = _u(str(spec.get("state") or ""), base)
    if not (url and state):
        return None
    safe = _u(str(spec.get("safe") or ""), base)
    safe_state = _u(str(spec.get("safe_state") or ""), base)
    reset = _u(str(spec.get("reset") or ""), base)
    sc = _scope(ctx)
    if sc is not None and not scope_mod.class_allowed(sc, "race"):
        raise netguard.SsrfBlocked("classe race excluida pelo escopo")
    method = str(spec.get("method") or "POST")
    # A leitura do estado e GET; o disparo usa o verbo do intake. Nenhum dos dois pode
    # sair se o scope nao autorizar o verbo.
    _check_method(ctx, "GET")
    _check_method(ctx, method)
    # O alvo e o estado (e o irmao/reset) tem de estar no scope antes de qualquer pedido;
    # o socket cru da corrida so sai depois desta validacao.
    for target in (url, state, safe, safe_state, reset):
        _check_url(ctx, target)
    body = spec.get("body") or ""
    headers = dict(spec.get("headers") or {})
    pat = str(spec.get("pat") or r"(\d+)")
    n = _n(spec.get("n"))

    if reset:
        witness.fetch({"method": "GET", "url": reset}, http, timeout)
    before = _count(http, state, pat, timeout)
    if before is None:
        ctx.state.setdefault("race_errors", []).append("sem contador em " + state)
        return None

    # 1) o que o servidor faz sem corrida: um pedido, um incremento
    witness.fetch({"method": method, "url": url, "headers": headers, "body": body}, http, timeout)
    after1 = _count(http, state, pat, timeout)
    if after1 is None or after1 != before + 1:
        ctx.state.setdefault("race_errors", []).append(
            "o endpoint nao aplica 1 por pedido (%s -> %s)" % (before, after1))
        return None

    # 2) a corrida
    round_trip = race_mod.rtt(url, timeout, scope=sc)
    burst = race_mod.Burst(url, n=n, method=method, headers=headers, body=body,
                           timeout=timeout, scope=sc)
    fired = burst.fire()
    after_n = _count(http, state, pat, timeout)
    if after_n is None:
        return None
    expected = after1 + n
    if after_n >= expected:
        return None                       # aplicou tudo: nao ha corrida a provar

    # 3) o controlo: o irmao com lock tem de aplicar exactamente n
    safe_expect = None
    if safe and safe_state:
        s_before = _count(http, safe_state, pat, timeout)
        race_mod.Burst(safe, n=n, method=method, headers=headers, body=body,
                       timeout=timeout, scope=sc).fire()
        s_after = _count(http, safe_state, pat, timeout)
        if s_before is None or s_after != s_before + n:
            return None                   # o irmao tambem perde: sem controlo, sem achado
        safe_expect = s_after

    data = {"url": url, "state": state, "expected": expected, "after_1": after1,
            "after_n": after_n, "perdidos": expected - after_n, "n": n,
            "rtt_s": round_trip, "window_ms": fired.get("window"),
            "sends_ms": fired.get("sends"),
            "status": [r.get("status") for r in fired.get("responses") or []],
            "safe_state": safe_state, "safe_expect": safe_expect,
            "erros": fired.get("errors")}
    from ..contract import redact_data
    ev = write_evidence(ctx, "e3d-race-%s.json" % hashlib.sha256(url.encode()).hexdigest()[:12],
                        json.dumps(redact_data(data), ensure_ascii=False, indent=1), stage="e3d")
    # `write_evidence` devolve o registo do ficheiro, nao o conteudo: o resumo (a janela e o
    # que se perdeu) vai tambem no dicionario, para o relatorio nao ter de abrir o JSON.
    ev = dict(ev, response_path=ev.get("path"), expected=expected, after_n=after_n,
              perdidos=expected - after_n, window_ms=fired.get("window"),
              rtt_s=round_trip, n=n)
    control = ({"request": {"method": "GET", "url": safe_state},
                "expect": {"n": safe_expect, "pat": pat}} if safe_expect is not None else None)
    w = Witness(kind="state", verifier="race_lost",
                request={"method": "GET", "url": state},
                expect={"n": expected, "pat": pat}, control=control, samples=2,
                note="%d pedidos em lockstep, %d aplicados" % (n, after_n - after1))
    return Candidate(
        stage="e3d", title="Corrida (single-packet): N pedidos, menos de N aplicados",
        cwe=["CWE-362", "CWE-841"], endpoint=url, payload=str(n) + "x",
        severity="high", confidence="proved", reachability="proved", evidence=ev,
        witness=w, proof="witness",
        dedup_key=hashlib.sha256(("e3d|race|" + url).encode()).hexdigest()[:16])


def run(ctx):
    t0 = time.time()
    res = StageResult(stage="e3d")
    raw = ctx.state.get("http_full")
    spec = ctx.state.get("accounts_spec") or {}
    base = str(spec.get("base") or "")
    races = [r for r in ((spec.get("surface") or {}).get("race") or [])
             if isinstance(r, dict) and r.get("url")]
    timeout = ctx.limits.timeout
    if not raw:
        ctx.state["coverage_rows"] = merge_rows(ctx.state.get("coverage_rows") or [],
                                                 _rows("sem transporte HTTP neste run"))
        return res
    if not races:
        ctx.state["coverage_rows"] = merge_rows(ctx.state.get("coverage_rows") or [],
                                                 _rows("sem surface.race no intake"))
        res.coverage.append(Coverage(stage="e3d", tool="race", tested=0,
                                     note="nenhuma corrida declarada"))
        return res
    sc = _scope(ctx)
    if sc is not None and not scope_mod.class_allowed(sc, "race"):
        note = "classe race excluida pelo scope"
        ctx.state["coverage_rows"] = merge_rows(ctx.state.get("coverage_rows") or [],
                                                _rows(note))
        res.coverage.append(Coverage(stage="e3d", tool="race", tested=0, note=note))
        res.seconds = round(time.time() - t0, 2)
        return res

    deadline = float(ctx.state.get("deadline") or 0)
    cands: list[Candidate] = []
    for item in races:
        if deadline and time.time() > deadline:
            res.errors.append("corrida cortada pelo prazo do run")
            break
        try:
            c = probe(ctx, base, item, raw, timeout)
        except Exception as e:                          # noqa: BLE001
            res.errors.append("race: " + repr(e)[:120])
            c = None
        if c is not None:
            cands.append(c)
    res.candidates.extend(cands)
    for err in ctx.state.get("race_errors") or []:
        res.errors.append(err)
    ctx.state["coverage_rows"] = merge_rows(
        ctx.state.get("coverage_rows") or [],
        _rows("", tested=len(races), failed=len(cands),
              note="%d corrida(s) declarada(s); %d com perda" % (len(races), len(cands))))
    res.coverage.append(Coverage(stage="e3d", tool="race", tested=len(races),
                                 note="%d achado(s) de corrida" % len(cands)))
    res.seconds = round(time.time() - t0, 2)
    return res
